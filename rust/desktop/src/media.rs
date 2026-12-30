//! Media keys and the system's card of the current track. Everything here lives on the main thread,
//! as macOS and Windows want.

use std::cell::RefCell;
use std::time::Duration;

use audio::{Engine, Event, Source};
use souvlaki::{MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition, PlatformConfig, SeekDirection};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};

#[derive(Default)]
struct Card {
    controls: Option<MediaControls>,
    now: Option<Source>,
    next: Option<Source>,
    playing: bool,
    position_ms: u64,
}

thread_local! {
    static CARD: RefCell<Card> = RefCell::default();
}

fn on_main(handle: &AppHandle, work: impl FnOnce(&mut Card) + Send + 'static) {
    let _ = handle.run_on_main_thread(move || CARD.with(|card| work(&mut card.borrow_mut())));
}

pub fn press(handle: &AppHandle, command: &'static str) {
    let _ = handle.emit("audio", Event::Pressed { command });
}

pub fn toggle(handle: &AppHandle) {
    let playing = CARD.with(|card| card.borrow().playing);
    press(handle, if playing { "pause" } else { "play" });
}

/// Called from setup, which runs on the main thread. Without a media service the app works as before.
pub fn start(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    let hwnd = window.hwnd().ok().map(|h| h.0.cast());
    #[cfg(not(target_os = "windows"))]
    let hwnd = None;
    let config = PlatformConfig { display_name: "We1ssMusic", dbus_name: "we1ssmusic", hwnd };
    let handle = window.app_handle().clone();
    let controls = MediaControls::new(config).and_then(|mut controls| {
        controls.attach(move |event| match event {
            MediaControlEvent::Play => press(&handle, "play"),
            MediaControlEvent::Pause | MediaControlEvent::Stop => press(&handle, "pause"),
            MediaControlEvent::Toggle => {
                let inner = handle.clone();
                let _ = handle.run_on_main_thread(move || toggle(&inner));
            }
            MediaControlEvent::Next => press(&handle, "next"),
            MediaControlEvent::Previous => press(&handle, "previous"),
            MediaControlEvent::SetPosition(MediaPosition(at)) => jump(&handle, at.as_millis() as u64),
            MediaControlEvent::SeekBy(way, by) => {
                let inner = handle.clone();
                let _ = handle.run_on_main_thread(move || {
                    let (at, by) = (CARD.with(|c| c.borrow().position_ms), by.as_millis() as u64);
                    jump(&inner, if matches!(way, SeekDirection::Forward) { at + by } else { at.saturating_sub(by) });
                });
            }
            MediaControlEvent::Raise => super::show(&handle),
            MediaControlEvent::Quit => handle.exit(0),
            _ => {}
        })?;
        Ok(controls)
    });
    match controls {
        Ok(controls) => CARD.with(|card| card.borrow_mut().controls = Some(controls)),
        Err(err) => eprintln!("no media keys: {err:?}"),
    }
}

fn jump(handle: &AppHandle, position_ms: u64) {
    if let Some(engine) = handle.try_state::<Engine>() {
        engine.seek(position_ms);
    }
}

impl Card {
    fn describe(&mut self) {
        let (Some(controls), Some(now)) = (&mut self.controls, &self.now) else { return };
        let _ = controls.set_metadata(MediaMetadata {
            title: Some(&now.title),
            artist: Some(&now.artist).filter(|t| !t.is_empty()).map(String::as_str),
            album: Some(&now.album).filter(|t| !t.is_empty()).map(String::as_str),
            cover_url: now.artwork.as_deref(),
            duration: (now.duration_ms > 0).then(|| Duration::from_millis(now.duration_ms)),
        });
    }
    fn tell(&mut self) {
        let progress = Some(MediaPosition(Duration::from_millis(self.position_ms)));
        let state = match (&self.now, self.playing) {
            (None, _) => MediaPlayback::Stopped,
            (_, true) => MediaPlayback::Playing { progress },
            (_, false) => MediaPlayback::Paused { progress },
        };
        if let Some(controls) = &mut self.controls {
            let _ = controls.set_playback(state);
        }
    }
}

pub fn show(handle: &AppHandle, source: Source) {
    on_main(handle, |card| {
        card.now = Some(source);
        card.next = None;
        card.describe();
    });
}
pub fn next(handle: &AppHandle, source: Option<Source>) {
    on_main(handle, |card| card.next = source);
}
pub fn stopped(handle: &AppHandle) {
    on_main(handle, |card| {
        (card.now, card.next, card.playing) = (None, None, false);
        card.tell();
    });
}
pub fn follow(handle: &AppHandle, event: &Event) {
    match event {
        Event::Status { position_ms, playing, .. } => {
            let (at, playing) = (*position_ms, *playing);
            on_main(handle, move |card| {
                (card.position_ms, card.playing) = (at, playing);
                card.tell();
            });
        }
        Event::Advanced { .. } => on_main(handle, |card| {
            card.now = card.next.take().or(card.now.take());
            card.position_ms = 0;
            card.describe();
        }),
        _ => {}
    }
}
