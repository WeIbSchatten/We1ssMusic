//! Sign-in keys: in the system's credential store, or, where a Linux has none, in a file only the user can read.

use std::path::{Path, PathBuf};

use tauri::State;

const SERVICE: &str = "com.we1bschatten.we1ssmusic";

pub struct Place(pub PathBuf);

/// A test run keeps its own keys, apart from those of the installed app.
fn entry() -> keyring::Result<keyring::Entry> {
    keyring::Entry::new(SERVICE, if std::env::var_os("WE1SSMUSIC_DATA").is_some() { "test" } else { "session" })
}

#[tauri::command(async)]
pub fn secret_load(place: State<'_, Place>) -> Option<String> {
    entry().and_then(|e| e.get_password()).ok().or_else(|| std::fs::read_to_string(&place.0).ok())
}

#[tauri::command(async)]
pub fn secret_save(place: State<'_, Place>, text: Option<String>) -> Result<(), String> {
    let Some(text) = text else {
        let _ = entry().and_then(|e| e.delete_credential());
        let _ = std::fs::remove_file(&place.0);
        return Ok(());
    };
    if entry().and_then(|e| e.set_password(&text)).is_ok() {
        let _ = std::fs::remove_file(&place.0);
        return Ok(());
    }
    write_private(&place.0, &text).map_err(|e| e.to_string())
}

fn write_private(path: &Path, text: &str) -> std::io::Result<()> {
    use std::io::Write;
    let part = path.with_extension("part");
    let mut options = std::fs::OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    std::os::unix::fs::OpenOptionsExt::mode(&mut options, 0o600);
    options.open(&part)?.write_all(text.as_bytes())?;
    std::fs::rename(part, path)
}
