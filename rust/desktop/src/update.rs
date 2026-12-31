//! New versions of the program: found among the releases on GitHub, fetched quietly, put in place when the person agrees.

use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use sha2::{Digest, Sha256};
use tauri::{AppHandle, Emitter, Manager, State};

type Failure = Box<dyn std::error::Error + Send + Sync>;

const LATEST: &str = "https://api.github.com/repos/WeIbSchatten/We1ssMusic/releases/latest";
const PAGE: &str = "https://github.com/WeIbSchatten/We1ssMusic/releases/latest";
const CURRENT: &str = env!("CARGO_PKG_VERSION");
const FIRST: Duration = Duration::from_secs(20);
const AGAIN: Duration = Duration::from_secs(6 * 3600);

#[cfg(target_os = "windows")]
const FILE: &str = "windows-x64-setup.exe";
#[cfg(target_os = "macos")]
const FILE: &str = "macos-universal.dmg";
#[cfg(target_os = "linux")]
const FILE: &str = "linux-x64";

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    #[default]
    None,
    Loading,
    Ready,
    /// There is a new version, but this copy cannot replace itself: the person gets the page.
    Page,
}

#[derive(Clone, Debug, Default, Serialize)]
pub struct Status {
    phase: Phase,
    version: String,
    page: &'static str,
    #[serde(skip)]
    file: PathBuf,
}

pub struct Updates {
    dir: PathBuf,
    http: reqwest::Client,
    latest: String,
    status: Mutex<Status>,
    /// Two looks at once would write into one file.
    looking: tokio::sync::Mutex<()>,
}

/// A test run may bring its own releases and install without a question.
fn test(name: &str) -> Option<String> {
    std::env::var_os("WE1SSMUSIC_DATA")?;
    std::env::var(name).ok()
}

impl Updates {
    pub fn new(dir: PathBuf) -> std::io::Result<Self> {
        std::fs::create_dir_all(&dir)?;
        let http = reqwest::Client::builder()
            .user_agent(concat!("We1ssMusic/", env!("CARGO_PKG_VERSION")))
            .connect_timeout(Duration::from_secs(20))
            .build();
        Ok(Self {
            dir,
            http: http.unwrap_or_default(),
            latest: test("WE1SSMUSIC_UPDATES").unwrap_or_else(|| LATEST.into()),
            status: Mutex::default(),
            looking: tokio::sync::Mutex::default(),
        })
    }

    fn status(&self) -> Status {
        self.status.lock().map(|s| s.clone()).unwrap_or_default()
    }

    fn set(&self, handle: &AppHandle, status: Status) {
        let _ = handle.emit("update", status.clone());
        if let Ok(mut s) = self.status.lock() {
            *s = status;
        }
    }

    async fn look(&self, handle: &AppHandle) -> Result<Status, Failure> {
        let _one = self.looking.lock().await;
        let answer =
            self.http.get(&self.latest).header("Accept", "application/vnd.github+json").timeout(Duration::from_secs(30)).send().await?;
        // Before the first release GitHub answers "not found".
        if answer.status() == reqwest::StatusCode::NOT_FOUND {
            return Ok(self.status());
        }
        let release: Value = answer.error_for_status()?.json().await?;
        let Some(found) = pick(&release, CURRENT, FILE) else {
            return Ok(self.status());
        };
        let before = self.status();
        if before.version == found.version && before.phase != Phase::Loading && before.phase != Phase::None {
            return Ok(before);
        }
        let mut status = Status { phase: Phase::Page, version: found.version.clone(), page: PAGE, file: PathBuf::new() };
        if !place().is_some_and(|p| replaceable(&p)) {
            self.set(handle, status.clone());
            return Ok(status);
        }
        status.phase = Phase::Loading;
        self.set(handle, status.clone());
        match self.bring(&found).await {
            Ok(file) => {
                status.phase = Phase::Ready;
                status.file = file;
                self.set(handle, status.clone());
                Ok(status)
            }
            Err(err) => {
                self.set(handle, Status::default());
                Err(err)
            }
        }
    }

    /// Downloads the file and compares it with the list of sums of the same release.
    async fn bring(&self, found: &Found) -> Result<PathBuf, Failure> {
        let sums = self.http.get(&found.sums).timeout(Duration::from_secs(30)).send().await?.error_for_status()?.text().await?;
        let wanted = sum_of(&sums, &found.name).ok_or("the release has no sum for this file")?;
        let done = self.dir.join(&found.name);
        if sum(done.clone()).await.is_ok_and(|have| have == wanted) {
            return Ok(done);
        }
        // Files of older versions are of no use.
        for old in std::fs::read_dir(&self.dir)?.flatten() {
            let _ = std::fs::remove_file(old.path());
        }
        let part = self.dir.join("part");
        crate::files::fetch(&self.http, &found.url, &part).await?;
        if sum(part.clone()).await? != wanted {
            let _ = std::fs::remove_file(&part);
            return Err("the file arrived damaged".into());
        }
        std::fs::rename(&part, &done)?;
        Ok(done)
    }
}

async fn sum(file: PathBuf) -> Result<String, Failure> {
    let work = tokio::task::spawn_blocking(move || -> std::io::Result<String> {
        let mut hash = Sha256::new();
        std::io::copy(&mut std::fs::File::open(file)?, &mut hash)?;
        Ok(hash.finalize().iter().map(|b| format!("{b:02x}")).collect())
    });
    Ok(work.await??)
}

#[derive(Debug, PartialEq, Eq)]
struct Found {
    version: String,
    name: String,
    url: String,
    sums: String,
}

fn number(version: &str) -> Option<[u64; 3]> {
    let mut parts = version.split('.').map(|p| p.parse().ok());
    let out = [parts.next()??, parts.next()??, parts.next()??];
    parts.next().is_none().then_some(out)
}

/// The release as an update for this program, when it is newer and has our file.
fn pick(release: &Value, current: &str, file: &str) -> Option<Found> {
    let version = release["tag_name"].as_str()?.strip_prefix('v')?;
    if number(version)? <= number(current)? {
        return None;
    }
    let name = format!("we1ssmusic-{version}-{file}");
    let files = release["assets"].as_array()?;
    let url = |name: &str| files.iter().find(|a| a["name"] == name)?["browser_download_url"].as_str().map(str::to_owned);
    Some(Found { version: version.into(), url: url(&name)?, sums: url("SHA256SUMS")?, name })
}

fn sum_of(list: &str, name: &str) -> Option<String> {
    list.lines().find_map(|line| {
        let (sum, file) = line.split_once(char::is_whitespace)?;
        (file.trim_start().trim_start_matches('*') == name && sum.len() == 64).then(|| sum.to_ascii_lowercase())
    })
}

/// What an update replaces: the program, on a Mac the whole bundle.
fn place() -> Option<PathBuf> {
    let program = std::env::current_exe().ok()?.canonicalize().ok()?;
    if cfg!(target_os = "macos") {
        let bundle = program.ancestors().nth(3)?;
        return (bundle.extension()? == "app").then(|| bundle.to_owned());
    }
    Some(program)
}

/// The installer of Windows brings its own place; elsewhere the folder must let us write.
fn replaceable(place: &Path) -> bool {
    if cfg!(target_os = "windows") {
        return true;
    }
    let Some(folder) = place.parent() else { return false };
    let probe = folder.join(format!(".we1ssmusic-{}", std::process::id()));
    let ok = std::fs::write(&probe, b"").is_ok();
    let _ = std::fs::remove_file(probe);
    ok
}

/// Puts a single file in the place of another in one step, so there is a whole program at every moment.
#[cfg(any(target_os = "linux", test))]
fn swap(new: &Path, place: &Path) -> std::io::Result<()> {
    let near = place.with_extension("new");
    std::fs::copy(new, &near)?;
    #[cfg(unix)]
    std::fs::set_permissions(&near, std::os::unix::fs::PermissionsExt::from_mode(0o755))?;
    std::fs::rename(near, place)
}

#[cfg(target_os = "windows")]
fn install(file: &Path, _: &Path) -> Result<(), Failure> {
    // Without a window; it waits for us to close, and opens the new version.
    Command::new(file).args(["/S", "/RELAUNCH"]).spawn()?;
    Ok(())
}

#[cfg(target_os = "linux")]
fn install(file: &Path, place: &Path) -> Result<(), Failure> {
    swap(file, place)?;
    after_us(&["sh", "-c", r#"exec "$0""#], place)
}

#[cfg(target_os = "macos")]
fn install(file: &Path, place: &Path) -> Result<(), Failure> {
    let run = |program: &str, args: &[&std::ffi::OsStr]| -> Result<(), Failure> {
        let out = Command::new(program).args(args).output()?;
        if out.status.success() { Ok(()) } else { Err(format!("{program}: {}", String::from_utf8_lossy(&out.stderr)).into()) }
    };
    let image = file.with_extension("mounted");
    let folder = place.parent().ok_or("no folder")?;
    let (new, old) = (folder.join(".We1ssMusic-new.app"), folder.join(".We1ssMusic-old.app"));
    let _ = std::fs::remove_dir_all(&new);
    let _ = std::fs::remove_dir_all(&old);
    std::fs::create_dir_all(&image)?;
    run(
        "hdiutil",
        &["attach".as_ref(), "-nobrowse".as_ref(), "-readonly".as_ref(), "-mountpoint".as_ref(), image.as_ref(), file.as_ref()],
    )?;
    let copied = run("ditto", &[image.join("We1ssMusic.app").as_ref(), new.as_ref()]);
    let _ = run("hdiutil", &["detach".as_ref(), "-force".as_ref(), image.as_ref()]);
    copied?;
    run("codesign", &["--verify".as_ref(), "--deep".as_ref(), "--strict".as_ref(), new.as_ref()])?;
    std::fs::rename(place, &old)?;
    if let Err(err) = std::fs::rename(&new, place) {
        std::fs::rename(&old, place)?;
        return Err(err.into());
    }
    let _ = std::fs::remove_dir_all(&old);
    // Not through "open": a test run must keep its environment.
    after_us(&["sh", "-c", r#"exec "$0/Contents/MacOS/we1ssmusic""#], place)
}

/// Starts a command when this process has ended: a second copy would only show the window of the first.
#[cfg(unix)]
fn after_us(command: &[&str], place: &Path) -> Result<(), Failure> {
    let wait = r#"n=0; while kill -0 "$1" 2>/dev/null && [ $n -lt 100 ]; do sleep 0.2; n=$((n+1)); done; shift; exec "$@""#;
    Command::new("sh").args(["-c", wait, "sh", &std::process::id().to_string()]).args(command).arg(place).spawn()?;
    Ok(())
}

pub fn start(handle: &AppHandle) {
    let handle = handle.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(if test("WE1SSMUSIC_UPDATES").is_some() { Duration::from_secs(3) } else { FIRST }).await;
        loop {
            let updates = handle.state::<Updates>();
            match updates.look(&handle).await {
                Ok(status) if status.phase == Phase::Ready && test("WE1SSMUSIC_UPDATE_NOW").is_some() => {
                    // Once: the new copy has the same environment.
                    let tried = updates.dir.with_file_name("updated");
                    if !tried.exists() && std::fs::write(&tried, &status.version).is_ok() {
                        crate::step(&format!("update: {:?}", update_install(handle.clone(), handle.state())));
                    }
                }
                Ok(status) => crate::step(&format!("updates: {:?} {}", status.phase, status.version)),
                Err(err) => crate::step(&format!("updates: {err}")),
            }
            tokio::time::sleep(AGAIN).await;
        }
    });
}

#[tauri::command]
pub fn update_status(updates: State<'_, Updates>) -> Status {
    updates.status()
}

#[tauri::command]
pub async fn update_check(handle: AppHandle, updates: State<'_, Updates>) -> Result<Status, String> {
    updates.look(&handle).await.map_err(|e| e.to_string())
}

/// Puts the new version in place and closes this one. The music stops only here.
#[tauri::command(async)]
pub fn update_install(handle: AppHandle, updates: State<'_, Updates>) -> Result<(), String> {
    let status = updates.status();
    let place = place().ok_or("no place")?;
    if status.phase != Phase::Ready {
        return Err("nothing to install".into());
    }
    install(&status.file, &place).map_err(|e| e.to_string())?;
    handle.exit(0);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str, files: &[&str]) -> Value {
        let files: Vec<_> =
            files.iter().map(|f| serde_json::json!({ "name": f, "browser_download_url": format!("https://x/{f}") })).collect();
        serde_json::json!({ "tag_name": tag, "assets": files })
    }

    #[test]
    fn only_a_newer_release_with_our_file_is_an_update() {
        let all = ["we1ssmusic-1.10.0-linux-x64", "SHA256SUMS"];
        let found = pick(&release("v1.10.0", &all), "1.9.3", "linux-x64").expect("an update");
        assert_eq!((found.version.as_str(), found.url.as_str()), ("1.10.0", "https://x/we1ssmusic-1.10.0-linux-x64"));
        for (tag, files, current) in [
            ("v1.10.0", &all[..], "1.10.0"),
            ("v1.10.0", &all, "2.0.0"),
            ("v1.10.0", &all[..1], "1.0.0"),
            ("nightly", &all, "1.0.0"),
            ("v1.10", &all, "1.0.0"),
        ] {
            assert_eq!(pick(&release(tag, files), current, "linux-x64"), None, "{tag} over {current}");
        }
        assert_eq!(pick(&release("v1.10.0", &all), "1.0.0", "windows-x64-setup.exe"), None);
        assert_eq!(pick(&serde_json::json!({ "message": "Not Found" }), "1.0.0", "linux-x64"), None);
    }

    #[test]
    fn sums_are_read_by_the_whole_name() {
        let (a, b) = ("a".repeat(64), "B".repeat(64));
        let list = format!("{a}  we1ssmusic-1.0.0-linux-x64\n{b} *setup.exe\nshort  other\n");
        assert_eq!(sum_of(&list, "we1ssmusic-1.0.0-linux-x64"), Some(a));
        assert_eq!(sum_of(&list, "setup.exe"), Some("b".repeat(64)));
        assert_eq!(sum_of(&list, "linux-x64"), None);
        assert_eq!(sum_of(&list, "other"), None);
    }

    #[tokio::test]
    async fn a_file_is_replaced_whole() {
        let dir = std::env::temp_dir().join(format!("we1ssmusic-swap-{}", std::process::id()));
        std::fs::create_dir_all(&dir).expect("a folder");
        let (new, place) = (dir.join("download"), dir.join("program"));
        std::fs::write(&new, "new").expect("written");
        std::fs::write(&place, "old").expect("written");
        assert!(replaceable(&place));
        swap(&new, &place).expect("replaced");
        assert_eq!(std::fs::read_to_string(&place).expect("there"), "new");
        assert_eq!(sum(place).await.expect("a sum"), "11507a0e2f5e69d5dfa40a62a1bd7b6ee57e6bcd85c67c9b8431b36fff21c437");
        std::fs::remove_dir_all(dir).expect("removed");
    }
}
