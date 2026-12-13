mod google;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    // CSV export: the Save dialog and writing the chosen file (plan M5).
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    // Google sign-in opens the browser; "Open the Drive folder" too (plan N1).
    .plugin(tauri_plugin_opener::init())
    .invoke_handler(tauri::generate_handler![
      google::google_authorize,
      google::google_token,
      google::google_revoke
    ])
    .setup(|app| {
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
