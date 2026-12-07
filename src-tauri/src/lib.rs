use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager};
use tauri_plugin_fs::FsExt;

#[derive(Default)]
struct PendingFiles(Mutex<Vec<String>>);

/// true depois de o frontend ter gravado tudo (ou do timeout): a próxima
/// ExitRequested já não é adiada.
static EXIT_READY: AtomicBool = AtomicBool::new(false);
/// Evita pedir ao frontend para gravar mais do que uma vez.
static EXIT_PENDING: AtomicBool = AtomicBool::new(false);

/// Chamado pelo frontend depois de gravar o que estava pendente.
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    EXIT_READY.store(true, Ordering::SeqCst);
    app.exit(0);
}

#[tauri::command]
fn allow_folder_scope(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.fs_scope()
        .allow_directory(&path, false)
        .map_err(|e| e.to_string())?;
    // asset protocol — para servir imagens locais via asset://
    app.asset_protocol_scope()
        .allow_directory(&path, false)
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn allow_file_scope(app: tauri::AppHandle, path: String) -> Result<(), String> {
    app.fs_scope()
        .allow_file(&path)
        .map_err(|e| e.to_string())?;
    // Para ficheiros externos, autorizar a pasta-mãe no asset protocol
    // (assim imagens na mesma pasta do .md são servidas)
    if let Some(parent) = std::path::Path::new(&path).parent() {
        app.asset_protocol_scope()
            .allow_directory(parent, false)
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn trash_file(path: String) -> Result<(), String> {
    trash::delete(&path).map_err(|e| e.to_string())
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
        .plugin(tauri_plugin_store::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![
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
                let mut pending = state.0.lock().unwrap();
                for url in urls {
                    if let Ok(path) = url.to_file_path() {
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
