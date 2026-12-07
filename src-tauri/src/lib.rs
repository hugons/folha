use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager};
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_fs::FsExt;

#[derive(Default)]
struct PendingFiles(Mutex<Vec<String>>);

/// Pastas e ficheiros que o utilizador autorizou explicitamente: pastas
/// escolhidas no diálogo nativo e ficheiros abertos pelo macOS (Finder,
/// "Abrir com"). Vivem no Rust para o JS não conseguir alargar o acesso ao
/// disco só por chamar um comando com um path qualquer.
#[derive(Default)]
struct Authorized {
    folders: Mutex<HashSet<PathBuf>>,
    files: Mutex<HashSet<PathBuf>>,
}

const AUTH_FILE: &str = "authorized-folders.json";
const EDITABLE_EXT: [&str; 4] = ["md", "markdown", "html", "htm"];

/// true depois de o frontend ter gravado tudo (ou do timeout): a próxima
/// ExitRequested já não é adiada.
static EXIT_READY: AtomicBool = AtomicBool::new(false);
/// Evita pedir ao frontend para gravar mais do que uma vez.
static EXIT_PENDING: AtomicBool = AtomicBool::new(false);

fn canonical(path: &str) -> Result<PathBuf, String> {
    std::fs::canonicalize(path).map_err(|e| format!("{path}: {e}"))
}

fn auth_file(app: &tauri::AppHandle) -> Option<PathBuf> {
    app.path().app_data_dir().ok().map(|d| d.join(AUTH_FILE))
}

fn save_folders(app: &tauri::AppHandle, folders: &HashSet<PathBuf>) {
    let Some(file) = auth_file(app) else { return };
    let list: Vec<String> = folders.iter().map(|p| p.to_string_lossy().into_owned()).collect();
    if let Some(dir) = file.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    if let Ok(json) = serde_json::to_string_pretty(&list) {
        let _ = std::fs::write(file, json);
    }
}

/// Carrega as pastas autorizadas. Na primeira corrida depois desta versão,
/// o ficheiro não existe: semear com a pasta atual e as recentes guardadas no
/// settings.json (escolhidas antes pelo utilizador), para não pedir de novo.
fn load_folders(app: &tauri::AppHandle) -> HashSet<PathBuf> {
    let mut set = HashSet::new();
    let Some(file) = auth_file(app) else { return set };
    if let Ok(text) = std::fs::read_to_string(&file) {
        if let Ok(list) = serde_json::from_str::<Vec<String>>(&text) {
            set.extend(list.into_iter().map(PathBuf::from));
        }
        return set;
    }
    let settings = file.with_file_name("settings.json");
    if let Ok(text) = std::fs::read_to_string(settings) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
            let mut paths: Vec<&str> = Vec::new();
            if let Some(p) = v.get("folderPath").and_then(|p| p.as_str()) {
                paths.push(p);
            }
            if let Some(list) = v.get("recentFolders").and_then(|p| p.as_array()) {
                paths.extend(list.iter().filter_map(|p| p.as_str()));
            }
            for p in paths {
                if let Ok(c) = canonical(p) {
                    set.insert(c);
                }
            }
        }
    }
    save_folders(app, &set);
    set
}

fn grant_folder(app: &tauri::AppHandle, dir: &Path) -> Result<(), String> {
    app.fs_scope()
        .allow_directory(dir, false)
        .map_err(|e| e.to_string())?;
    // asset protocol: para servir imagens locais via asset://
    app.asset_protocol_scope()
        .allow_directory(dir, false)
        .map_err(|e| e.to_string())?;
    Ok(())
}

/// Chamado pelo frontend depois de gravar o que estava pendente.
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    EXIT_READY.store(true, Ordering::SeqCst);
    app.exit(0);
}

/// Abre o diálogo nativo de escolha de pasta e autoriza a pasta escolhida.
/// É a única forma de acrescentar uma pasta nova à lista.
#[tauri::command]
async fn pick_folder(
    app: tauri::AppHandle,
    auth: tauri::State<'_, Authorized>,
) -> Result<Option<String>, String> {
    let Some(picked) = app.dialog().file().blocking_pick_folder() else {
        return Ok(None);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    let dir = std::fs::canonicalize(&path).map_err(|e| e.to_string())?;
    grant_folder(&app, &dir)?;
    {
        let mut folders = auth.folders.lock().unwrap();
        folders.insert(dir.clone());
        save_folders(&app, &folders);
    }
    Ok(Some(dir.to_string_lossy().into_owned()))
}

/// Volta a dar acesso a uma pasta já autorizada (pasta guardada / recentes).
#[tauri::command]
fn allow_folder_scope(
    app: tauri::AppHandle,
    auth: tauri::State<Authorized>,
    path: String,
) -> Result<(), String> {
    let dir = canonical(&path)?;
    if !auth.folders.lock().unwrap().contains(&dir) {
        return Err(format!("Pasta não autorizada: {path}"));
    }
    grant_folder(&app, &dir)
}

/// Dá acesso a um ficheiro aberto pelo macOS (Finder, "Abrir com").
#[tauri::command]
fn allow_file_scope(
    app: tauri::AppHandle,
    auth: tauri::State<Authorized>,
    path: String,
) -> Result<(), String> {
    let file = canonical(&path)?;
    if !auth.files.lock().unwrap().contains(&file) {
        return Err(format!("Ficheiro não autorizado: {path}"));
    }
    app.fs_scope().allow_file(&file).map_err(|e| e.to_string())?;
    // Autorizar a pasta-mãe no asset protocol, para as imagens na mesma
    // pasta do .md serem servidas.
    if let Some(parent) = file.parent() {
        app.asset_protocol_scope()
            .allow_directory(parent, false)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Manda para o Lixo um ficheiro .md/.html que esteja diretamente dentro de
/// uma pasta autorizada (ou que tenha sido aberto pelo macOS).
#[tauri::command]
fn trash_file(auth: tauri::State<Authorized>, path: String) -> Result<(), String> {
    let file = canonical(&path)?;
    if !file.is_file() {
        return Err(format!("Não é um ficheiro: {path}"));
    }
    let ext_ok = file
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| EDITABLE_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false);
    if !ext_ok {
        return Err(format!("Tipo de ficheiro não permitido: {path}"));
    }
    let in_folder = file
        .parent()
        .map(|p| auth.folders.lock().unwrap().contains(p))
        .unwrap_or(false);
    let opened = auth.files.lock().unwrap().contains(&file);
    if !in_folder && !opened {
        return Err(format!("Fora das pastas autorizadas: {path}"));
    }
    trash::delete(&file).map_err(|e| e.to_string())
}

#[tauri::command]
fn take_pending_files(state: tauri::State<PendingFiles>) -> Vec<String> {
    let mut v = state.0.lock().unwrap();
    std::mem::take(&mut *v)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .manage(PendingFiles::default())
        .manage(Authorized::default())
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let folders = load_folders(app.handle());
            *app.state::<Authorized>().folders.lock().unwrap() = folders;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            pick_folder,
            allow_folder_scope,
            allow_file_scope,
            trash_file,
            take_pending_files,
            exit_app
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
            // ⌘Q / Quit: adiar a saída para o frontend gravar o que tem pendente
            // (o autosave tem um debounce de 800 ms). Se o frontend não
            // responder em 3 s, sai na mesma.
            if let tauri::RunEvent::ExitRequested { api, code, .. } = &event {
                if code.is_none() && !EXIT_READY.load(Ordering::SeqCst) {
                    api.prevent_exit();
                    if !EXIT_PENDING.swap(true, Ordering::SeqCst) {
                        let _ = app_handle.emit("app-exit-requested", ());
                        let handle = app_handle.clone();
                        std::thread::spawn(move || {
                            std::thread::sleep(Duration::from_secs(3));
                            EXIT_READY.store(true, Ordering::SeqCst);
                            handle.exit(0);
                        });
                    }
                    return;
                }
            }
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = event {
                let state = app_handle.state::<PendingFiles>();
                let auth = app_handle.state::<Authorized>();
                let mut pending = state.0.lock().unwrap();
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
                        if let Ok(c) = std::fs::canonicalize(&path) {
                            auth.files.lock().unwrap().insert(c);
                        }
                        let s = path.to_string_lossy().to_string();
                        pending.push(s.clone());
                        let _ = app_handle.emit("open-file", s);
                    }
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app_handle, event);
        });
}
