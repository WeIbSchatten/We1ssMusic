//! Music saved for offline.

use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use serde::Serialize;
use tauri::State;
use tokio::io::AsyncWriteExt;

pub struct Folder {
    dir: PathBuf,
    http: reqwest::Client,
}

#[derive(Serialize)]
pub struct Saved {
    path: String,
    size: u64,
}

impl Folder {
    pub fn new(dir: PathBuf) -> std::io::Result<Self> {
        std::fs::create_dir_all(&dir)?;
        Ok(Self { dir, http: reqwest::Client::new() })
    }
    /// The page gives only names, never paths: nothing outside the folder can be read or removed.
    fn at(&self, name: &str) -> Result<PathBuf, String> {
        let plain = !name.is_empty()
            && name.len() < 120
            && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.')
            && !name.starts_with('.');
        if plain { Ok(self.dir.join(name)) } else { Err("bad name".into()) }
    }
}

pub async fn fetch(http: &reqwest::Client, url: &str, part: &Path) -> Result<u64, Box<dyn std::error::Error + Send + Sync>> {
    let answer = http.get(url).send().await?.error_for_status()?;
    let expected = answer.content_length();
    let mut file = tokio::fs::File::create(part).await?;
    let (mut stream, mut size) = (answer.bytes_stream(), 0);
    while let Some(bytes) = stream.next().await {
        let bytes = bytes?;
        size += bytes.len() as u64;
        file.write_all(&bytes).await?;
    }
    file.sync_all().await?;
    if expected.is_some_and(|e| e != size) {
        return Err("the file is not whole".into());
    }
    Ok(size)
}

#[tauri::command]
pub async fn file_download(folder: State<'_, Folder>, id: String, url: String) -> Result<Saved, String> {
    let name: String = id.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '_' }).collect::<String>() + ".m4a";
    let (done, part) = (folder.at(&name)?, folder.at(&format!("{name}.part"))?);
    match fetch(&folder.http, &url, &part).await {
        Ok(size) => {
            tokio::fs::rename(part, done).await.map_err(|e| e.to_string())?;
            Ok(Saved { path: name, size })
        }
        Err(err) => {
            let _ = tokio::fs::remove_file(part).await;
            // The address holds a signature and must not get into messages.
            Err(err.to_string().split(" for url").next().unwrap_or_default().to_owned())
        }
    }
}

#[tauri::command]
pub fn file_local(folder: State<'_, Folder>, path: String) -> Option<String> {
    let path = folder.at(&path).ok()?;
    path.is_file().then(|| path.to_string_lossy().into_owned())
}

#[tauri::command]
pub fn file_remove(folder: State<'_, Folder>, path: String) -> Result<(), String> {
    match std::fs::remove_file(folder.at(&path)?) {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
        _ => Ok(()),
    }
}

#[tauri::command(async)]
pub fn file_clear(folder: State<'_, Folder>) -> Result<(), String> {
    std::fs::remove_dir_all(&folder.dir).and_then(|()| std::fs::create_dir_all(&folder.dir)).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_cannot_leave_the_folder() {
        let folder = Folder { dir: PathBuf::from("music"), http: reqwest::Client::new() };
        for bad in ["", "..", ".hidden", "../x", "a/b", "a\\b", "C:x", "x\0"] {
            assert!(folder.at(bad).is_err(), "{bad:?}");
        }
        assert!(folder.at("lib_eu_0123.m4a").is_ok());
    }
}
