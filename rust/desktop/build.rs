/// The window may call these and nothing else.
const COMMANDS: &[&str] = &[
    "audio_load",
    "audio_prepare",
    "audio_play",
    "audio_pause",
    "audio_seek",
    "audio_volume",
    "audio_stop",
    "secret_load",
    "secret_save",
    "file_download",
    "file_local",
    "file_remove",
    "file_clear",
    "open_url",
    "trace",
    "auth_listen",
    "update_status",
    "update_check",
    "update_install",
];

fn main() {
    let attributes = tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS));
    tauri_build::try_build(attributes).expect("tauri.conf.json and the capabilities are valid");
}
