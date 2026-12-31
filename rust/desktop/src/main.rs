//! We1ssMusic for computers: the app's screens in a Tauri window, the sound from the `audio` crate.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod files;
mod media;
mod secrets;
mod update;

use std::error::Error;
use std::path::PathBuf;

use audio::{Engine, Event, Source};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::Color;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder, WindowEvent};

const LABEL: &str = "main";

/// Where the app keeps its files; a test run names another folder.
fn data_dir() -> Result<PathBuf, Box<dyn Error>> {
    let named = std::env::var_os("WE1SSMUSIC_DATA").map(PathBuf::from);
    let dir = named.or_else(|| Some(dirs::data_local_dir()?.join("We1ssMusic"))).ok_or("no folder for data")?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir)
}

#[tauri::command]
fn audio_load(engine: State<'_, Engine>, handle: AppHandle, source: Source, position_ms: u64, play: bool) {
    media::show(&handle, source.clone());
    engine.load(source, position_ms, play);
}
#[tauri::command]
fn audio_prepare(engine: State<'_, Engine>, handle: AppHandle, next: Option<Source>) {
    media::next(&handle, next.clone());
    engine.prepare(next);
}
#[tauri::command]
fn audio_play(engine: State<'_, Engine>) {
    engine.play();
}
#[tauri::command]
fn audio_pause(engine: State<'_, Engine>) {
    engine.pause();
}
#[tauri::command]
fn audio_seek(engine: State<'_, Engine>, position_ms: u64) {
    engine.seek(position_ms);
}
#[tauri::command]
fn audio_volume(engine: State<'_, Engine>, share: f32) {
    engine.volume(share);
}
#[tauri::command]
fn audio_stop(engine: State<'_, Engine>, handle: AppHandle) {
    engine.stop();
    media::stopped(&handle);
}

/// Set for a test run: the page and the steps of the start are written to the log.
fn tracing() -> bool {
    std::env::var_os("WE1SSMUSIC_TRACE").is_some()
}

fn step(name: &str) {
    if tracing() {
        eprintln!("start: {name}");
    }
}

#[tauri::command]
fn trace(text: &str) {
    if tracing() {
        eprintln!("page: {text}");
    }
}

/// Opens a page of a source in the browser. Only web addresses: anything else could start a program.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    // This computer itself is allowed for the development server.
    if !url.starts_with("https://") && !url.starts_with("http://127.0.0.1:") {
        return Err("only https".into());
    }
    // A test run plays the browser itself.
    if tracing() {
        eprintln!("open: {url}");
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    let mut command = {
        // Not through cmd, which would read & and other signs of the address as its own.
        let mut c = std::process::Command::new("rundll32");
        c.args(["url.dll,FileProtocolHandler", &url]);
        c
    };
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut c = std::process::Command::new("open");
        c.arg(&url);
        c
    };
    #[cfg(target_os = "linux")]
    let mut command = {
        let mut c = std::process::Command::new("xdg-open");
        c.arg(&url);
        c
    };
    command.spawn().map(drop).map_err(|e| e.to_string())
}

fn show(handle: &AppHandle) {
    if let Some(window) = handle.get_webview_window(LABEL) {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn setup(handle: &AppHandle) -> Result<(), Box<dyn Error>> {
    let dir = data_dir()?;
    handle.manage(files::Folder::new(dir.join("music"))?);
    handle.manage(secrets::Place(dir.join("session")));
    handle.manage(auth::Waiting::default());
    handle.manage(update::Updates::new(dir.join("updates"))?);
    let window = open_window(handle, &dir)?;
    step("window");
    media::start(&window);
    step("media keys");
    let teller = handle.clone();
    let engine = tauri::async_runtime::block_on(async move {
        Engine::new(move |event: Event| {
            media::follow(&teller, &event);
            let _ = teller.emit("audio", event);
        })
    })?;
    handle.manage(engine);
    step("sound");
    let in_tray = tray(handle).is_ok();
    update::start(handle);
    step(if in_tray { "tray" } else { "no tray" });
    // The close button leaves the music playing in the tray. Without a tray nothing could bring the window back.
    let hidden = window.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event
            && in_tray
        {
            api.prevent_close();
            let _ = hidden.hide();
        }
    });
    Ok(())
}

fn open_window(handle: &AppHandle, dir: &std::path::Path) -> Result<tauri::WebviewWindow, Box<dyn Error>> {
    let script = if tracing() { include_str!("trace.js") } else { "" };
    let window = WebviewWindowBuilder::new(handle, LABEL, WebviewUrl::default())
        .initialization_script(script)
        .title("We1ssMusic")
        .inner_size(1280.0, 820.0)
        .min_inner_size(380.0, 600.0)
        .background_color(Color(7, 11, 20, 255))
        .data_directory(dir.join("webview"))
        // The window never leaves the app: links open in the browser through open_url.
        .on_navigation(|url| matches!((url.scheme(), url.host_str()), ("tauri", _) | (_, Some("tauri.localhost"))))
        .build()?;
    Ok(window)
}

fn tray(handle: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(handle, "open", "We1ssMusic", true, None::<&str>)?;
    let toggle = MenuItem::with_id(handle, "toggle", "Play / Pause", true, None::<&str>)?;
    let next = MenuItem::with_id(handle, "next", "Next", true, None::<&str>)?;
    let quit = MenuItem::with_id(handle, "quit", "Quit", true, None::<&str>)?;
    let mut builder = TrayIconBuilder::new()
        .tooltip("We1ssMusic")
        .menu(&Menu::with_items(handle, &[&open, &toggle, &next, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|handle, event| match event.id().as_ref() {
            "open" => show(handle),
            "toggle" => media::toggle(handle),
            "next" => media::press(handle, "next"),
            "quit" => handle.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = handle.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(handle)?;
    Ok(())
}

/// WebKitGTK's GPU path leaves the window empty on some drivers; the user's own choice wins.
#[cfg(target_os = "linux")]
#[allow(unsafe_code)]
fn draw_without_gpu_buffers() {
    const SWITCH: &str = "WEBKIT_DISABLE_DMABUF_RENDERER";
    if std::env::var_os(SWITCH).is_none() {
        // SAFETY: called first in main, while no other thread can read the environment.
        unsafe { std::env::set_var(SWITCH, "1") };
    }
}

fn main() {
    #[cfg(target_os = "linux")]
    draw_without_gpu_buffers();
    let built = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|handle, _, _| show(handle)))
        .invoke_handler(tauri::generate_handler![
            audio_load,
            audio_prepare,
            audio_play,
            audio_pause,
            audio_seek,
            audio_volume,
            audio_stop,
            open_url,
            trace,
            auth::auth_listen,
            update::update_status,
            update::update_check,
            update::update_install,
            secrets::secret_load,
            secrets::secret_save,
            files::file_download,
            files::file_local,
            files::file_remove,
            files::file_clear,
        ])
        .setup(|app| setup(app.handle()))
        .build(tauri::generate_context!());
    match built {
        Ok(app) => app.run(|_handle, _event| {
            // A click on the Dock icon brings back the window that the close button hid.
            #[cfg(target_os = "macos")]
            if let RunEvent::Reopen { .. } = _event {
                show(_handle);
            }
            #[cfg(not(target_os = "macos"))]
            let _: Option<RunEvent> = None;
        }),
        Err(err) => {
            eprintln!("We1ssMusic did not start: {err}");
            std::process::exit(1);
        }
    }
}
