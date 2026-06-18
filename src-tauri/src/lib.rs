use std::sync::Mutex;
use tauri::{Emitter, Manager};
use tauri_plugin_fs::FsExt;

#[derive(Default)]
struct PendingFiles(Mutex<Vec<String>>);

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
            take_pending_files
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(|app_handle, event| {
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
