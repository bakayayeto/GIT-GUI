mod git_commands;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            git_commands::open_repository,
            git_commands::clone_repository,
            git_commands::get_working_status,
            git_commands::get_file_diff,
            git_commands::get_commit_diff,
            git_commands::stage_file,
            git_commands::unstage_file,
            git_commands::stage_all,
            git_commands::discard_file_changes,
            git_commands::create_commit,
            git_commands::list_branches,
            git_commands::checkout_branch,
            git_commands::create_branch,
            git_commands::stash_save,
            git_commands::stash_pop,
            git_commands::git_pull,
            git_commands::git_push,
        ])
        .run(tauri::generate_context!())
        .expect("error while running ChronoGit Tauri application");
}
