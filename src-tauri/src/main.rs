#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod codex;
mod files;
mod program;
mod provider;
use files::{Directory, Scan};
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};
use tauri_plugin_dialog::DialogExt;

fn registry(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(app
        .path()
        .app_config_dir()
        .map_err(|e| e.to_string())?
        .join("roots"))
}

#[tauri::command]
async fn choose_vault(app: AppHandle, default_folder: bool) -> Result<Option<Directory>, String> {
    let path = if default_folder {
        let path = app
            .path()
            .document_dir()
            .map_err(|e| e.to_string())?
            .join("Mininote");
        fs::create_dir_all(&path).map_err(|e| e.to_string())?;
        path
    } else {
        let Some(picked) = app
            .dialog()
            .file()
            .set_title("Choose a notes folder")
            .blocking_pick_folder()
        else {
            return Ok(None);
        };
        picked.into_path().map_err(|e| e.to_string())?
    };
    files::remember(&registry(&app)?, &path).map(Some)
}
fn root(app: &AppHandle, id: &str) -> Result<PathBuf, String> {
    files::resolve(&registry(app)?, id)
}

#[tauri::command]
async fn scan_vault(app: AppHandle, id: String) -> Result<Scan, String> {
    let folder = root(&app, &id)?;
    tauri::async_runtime::spawn_blocking(move || files::scan(&folder))
        .await
        .map_err(|e| e.to_string())?
}
#[tauri::command]
async fn read_image(
    app: AppHandle,
    id: String,
    path: String,
) -> Result<tauri::ipc::Response, String> {
    let folder = root(&app, &id)?;
    let bytes = tauri::async_runtime::spawn_blocking(move || files::image(&folder, &path))
        .await
        .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(bytes))
}
fn binary<'r>(
    request: &'r tauri::ipc::Request<'_>,
    header: &str,
) -> Result<(&'r str, &'r [u8]), String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("Expected binary data.".into());
    };
    let value = request
        .headers()
        .get(header)
        .and_then(|v| v.to_str().ok())
        .ok_or("Missing file information.")?;
    Ok((value, bytes))
}

#[tauri::command]
async fn store_image(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<String, String> {
    let (id, bytes) = binary(&request, "x-vault-id")?;
    files::store_image(&root(&app, id)?, bytes)
}

#[tauri::command]
async fn write_note(
    app: AppHandle,
    id: String,
    path: String,
    text: String,
    expected: Option<String>,
) -> Result<(), String> {
    files::write(&root(&app, &id)?, &path, &text, expected.as_deref())
}
#[tauri::command]
async fn trash_note(
    app: AppHandle,
    id: String,
    path: String,
    expected: String,
) -> Result<(), String> {
    files::trash(&root(&app, &id)?, &path, &expected)
}
#[tauri::command]
async fn make_directory(app: AppHandle, id: String, path: String) -> Result<(), String> {
    files::mkdir(&root(&app, &id)?, &path)
}
#[tauri::command]
async fn export_file(app: AppHandle, request: tauri::ipc::Request<'_>) -> Result<bool, String> {
    let (encoded, bytes) = binary(&request, "x-export-name")?;
    let name = percent_encoding::percent_decode_str(encoded)
        .decode_utf8()
        .map_err(|e| e.to_string())?
        .into_owned();
    let file = std::path::Path::new(&name);
    if file.file_name().and_then(|s| s.to_str()) != Some(name.as_str())
        || !(name.to_lowercase().ends_with(".md")
            || name.to_lowercase().ends_with(".tex")
            || name.ends_with(".pdf")
            || name.ends_with(".zip"))
    {
        return Err("Choose a Markdown, LaTeX, PDF or ZIP file.".into());
    }
    let Some(picked) = app
        .dialog()
        .file()
        .set_file_name(&name)
        .blocking_save_file()
    else {
        return Ok(false);
    };
    let path = picked.into_path().map_err(|e| e.to_string())?;
    files::export(&path, bytes)?;
    Ok(true)
}
#[test]
fn desktop_can_finish_closing_after_save() {
    // The main window intercepts Close to save files. Tauri's default ACL
    // excludes destroy, so omitting this grant traps the user in the app.
    let config: serde_json::Value =
        serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
    assert_eq!(config["windows"], serde_json::json!(["main"]));
    assert!(config["permissions"]
        .as_array()
        .unwrap()
        .iter()
        .any(|value| value == "core:window:allow-destroy"));
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(codex::Requests::default())
        .invoke_handler(tauri::generate_handler![
            provider::ask_provider,
            codex::check_codex,
            codex::ask_codex,
            codex::stop_codex,
            choose_vault,
            scan_vault,
            read_image,
            store_image,
            write_note,
            trash_note,
            make_directory,
            export_file
        ])
        .run(tauri::generate_context!())
        .expect("Could not run Mininote");
}
