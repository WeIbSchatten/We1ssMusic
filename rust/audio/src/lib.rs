//! The sound of the desktop app: decoding ahead in a thread of its own, moving from track to track
//! without a gap, and following the system's output device.

mod feed;
mod open;

use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender, channel};
use std::sync::{
    Arc,
    atomic::{AtomicBool, Ordering},
};
use std::time::Duration;

use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::{DeviceSinkBuilder, MixerDeviceSink, Player, cpal};
use serde::{Deserialize, Serialize};

use feed::Feed;

const TICK: Duration = Duration::from_millis(200);
/// Ticks between reports of the position, and between looks at the output device.
const REPORT: u32 = 5;
const LOOK: u32 = 10;

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Source {
    pub qid: String,
    pub url: String,
    #[serde(default)]
    pub gain_db: f32,
    #[serde(default)]
    pub duration_ms: u64,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub artwork: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum Event {
    Status { qid: String, position_ms: u64, playing: bool, buffering: bool },
    Advanced { qid: String },
    Ended { qid: String },
    Error { qid: String, message: String },
    Pressed { command: &'static str },
}

enum Order {
    Load { source: Source, position_ms: u64, play: bool },
    Prepare(Option<Source>),
    Opened { number: u64, source: Source, feed: Result<Feed, String> },
    Play,
    Pause,
    Seek(u64),
    Volume(f32),
    Stop,
}

/// Gives orders to the audio thread. Cloning gives another handle to the same sound.
#[derive(Clone)]
pub struct Engine {
    orders: Sender<Order>,
}

impl Engine {
    /// Needs a running tokio runtime: files are fetched on it.
    pub fn new(tell: impl Fn(Event) + Send + 'static) -> std::io::Result<Self> {
        let (orders, inbox) = channel();
        let runtime = tokio::runtime::Handle::current();
        let back = orders.clone();
        std::thread::Builder::new().name("audio".into()).spawn(move || Deck::new(tell, runtime, back).run(&inbox))?;
        Ok(Self { orders })
    }

    fn send(&self, order: Order) {
        let _ = self.orders.send(order);
    }
    pub fn load(&self, source: Source, position_ms: u64, play: bool) {
        self.send(Order::Load { source, position_ms, play });
    }
    /// What comes after the current track; it begins without a gap.
    pub fn prepare(&self, next: Option<Source>) {
        self.send(Order::Prepare(next));
    }
    pub fn play(&self) {
        self.send(Order::Play);
    }
    pub fn pause(&self) {
        self.send(Order::Pause);
    }
    pub fn seek(&self, position_ms: u64) {
        self.send(Order::Seek(position_ms));
    }
    pub fn volume(&self, share: f32) {
        self.send(Order::Volume(share));
    }
    pub fn stop(&self) {
        self.send(Order::Stop);
    }
}

struct Track {
    source: Source,
    feed: Feed,
}

struct Output {
    player: Player,
    broken: Arc<AtomicBool>,
    device: Option<String>,
    _sink: MixerDeviceSink,
}

fn default_device() -> Option<String> {
    cpal::default_host().default_output_device()?.id().ok().map(|id| id.to_string())
}

impl Output {
    fn open() -> Result<Self, String> {
        let broken = Arc::new(AtomicBool::new(false));
        let flag = broken.clone();
        let sink = DeviceSinkBuilder::from_default_device()
            .map(|b| b.with_error_callback(move |_| flag.store(true, Ordering::Relaxed)))
            .and_then(|b| b.open_stream());
        let mut sink = match sink {
            Ok(sink) => sink,
            // An unusual default device: let the library look for a configuration that works.
            Err(_) => DeviceSinkBuilder::open_default_sink().map_err(|e| e.to_string())?,
        };
        sink.log_on_drop(false);
        let player = Player::connect_new(sink.mixer());
        Ok(Self { player, broken, device: default_device(), _sink: sink })
    }
}

struct Deck<T> {
    tell: T,
    runtime: tokio::runtime::Handle,
    back: Sender<Order>,
    output: Option<Output>,
    now: Option<Track>,
    next: Option<Track>,
    /// Files on their way, by the number of the request; a newer order makes them useless.
    wanted_now: u64,
    wanted_next: u64,
    counter: u64,
    start_ms: u64,
    playing: bool,
    volume: f32,
    ticks: u32,
    stuck: Option<u64>,
}

impl<T: Fn(Event)> Deck<T> {
    fn new(tell: T, runtime: tokio::runtime::Handle, back: Sender<Order>) -> Self {
        Self {
            tell,
            runtime,
            back,
            output: None,
            now: None,
            next: None,
            wanted_now: 0,
            wanted_next: 0,
            counter: 0,
            start_ms: 0,
            playing: false,
            volume: 1.0,
            ticks: 0,
            stuck: None,
        }
    }

    fn run(mut self, inbox: &Receiver<Order>) {
        loop {
            match inbox.recv_timeout(TICK) {
                Ok(order) => self.obey(order),
                Err(RecvTimeoutError::Timeout) => {}
                Err(RecvTimeoutError::Disconnected) => return,
            }
            self.watch();
        }
    }

    fn fetch(&mut self, source: Source) -> u64 {
        self.counter += 1;
        let (number, back) = (self.counter, self.back.clone());
        self.runtime.spawn(async move {
            let feed = open::open(&source).await;
            let _ = back.send(Order::Opened { number, source, feed });
        });
        number
    }

    fn obey(&mut self, order: Order) {
        match order {
            Order::Load { source, position_ms, play } => {
                self.silence();
                self.playing = play;
                self.start_ms = position_ms;
                self.wanted_now = self.fetch(source.clone());
                (self.tell)(Event::Status { qid: source.qid, position_ms, playing: play, buffering: true });
            }
            Order::Prepare(None) => {
                self.wanted_next = 0;
                self.drop_next();
            }
            Order::Prepare(Some(source)) => {
                if self.next.as_ref().is_some_and(|n| n.source.qid == source.qid) {
                    return;
                }
                self.drop_next();
                self.wanted_next = self.fetch(source);
            }
            Order::Opened { number, source, feed } if number == self.wanted_now => {
                self.wanted_now = 0;
                match feed {
                    Ok(feed) => {
                        if self.start_ms > 0 {
                            feed.seek(self.start_ms);
                        }
                        self.now = Some(Track { source, feed });
                        self.connect();
                    }
                    Err(message) => (self.tell)(Event::Error { qid: source.qid, message }),
                }
            }
            Order::Opened { number, source, feed } if number == self.wanted_next => {
                self.wanted_next = 0;
                // A next track that cannot be opened is reported when its turn comes.
                if let Ok(feed) = feed {
                    if let Some(output) = &self.output {
                        output.player.append(feed.source());
                    }
                    self.next = Some(Track { source, feed });
                }
            }
            Order::Opened { .. } => {}
            Order::Play => {
                self.playing = true;
                if self.output.is_none() {
                    self.connect();
                } else if let Some(output) = &self.output {
                    output.player.play();
                }
                self.report();
            }
            Order::Pause => {
                self.playing = false;
                if let Some(output) = &self.output {
                    output.player.pause();
                }
                self.report();
            }
            Order::Seek(ms) => {
                if let Some(now) = &self.now {
                    now.feed.seek(ms);
                } else {
                    self.start_ms = ms;
                }
                self.report();
            }
            Order::Volume(share) => {
                self.volume = share.clamp(0.0, 1.0);
                if let Some(output) = &self.output {
                    output.player.set_volume(self.volume);
                }
            }
            Order::Stop => self.silence(),
        }
    }

    fn silence(&mut self) {
        (self.wanted_now, self.wanted_next) = (0, 0);
        (self.now, self.next, self.output) = (None, None, None);
        self.playing = false;
        self.stuck = None;
    }

    /// Rebuilds the queue of the output from what is loaded: at the start and after the device has changed.
    fn connect(&mut self) {
        self.output = None;
        let Some(now) = &self.now else { return };
        match Output::open() {
            Ok(output) => {
                output.player.set_volume(self.volume);
                if !self.playing {
                    output.player.pause();
                }
                output.player.append(now.feed.source());
                if let Some(next) = &self.next {
                    output.player.append(next.feed.source());
                }
                self.output = Some(output);
                self.report();
            }
            Err(message) => {
                // No speakers now. The music waits and goes on when they appear.
                eprintln!("no sound output: {message}");
                self.report();
            }
        }
    }

    /// The queue of the output cannot give a track back, so it is built again.
    fn drop_next(&mut self) {
        if self.next.take().is_some() {
            self.connect();
        }
    }

    fn report(&self) {
        if let Some(now) = &self.now {
            let buffering = self.playing && (self.output.is_none() || now.feed.starving());
            (self.tell)(Event::Status {
                qid: now.source.qid.clone(),
                position_ms: now.feed.position_ms(),
                playing: self.playing,
                buffering,
            });
        }
    }

    fn watch(&mut self) {
        self.ticks = self.ticks.wrapping_add(1);
        if let Some(next) = &self.next
            && next.feed.started()
        {
            self.now = self.next.take();
            let qid = self.now.as_ref().map(|t| t.source.qid.clone()).unwrap_or_default();
            (self.tell)(Event::Advanced { qid });
            self.report();
            return;
        }
        if let Some(now) = &self.now
            && now.feed.ended()
            && self.next.is_none()
        {
            let qid = now.source.qid.clone();
            let failed = now.feed.failure();
            self.silence();
            (self.tell)(match failed {
                Some(message) => Event::Error { qid, message },
                None => Event::Ended { qid },
            });
            return;
        }
        if self.ticks.is_multiple_of(LOOK) && self.now.is_some() {
            let lost = match &self.output {
                None => self.playing,
                Some(output) => output.broken.load(Ordering::Relaxed) || output.device != default_device(),
            };
            if lost {
                self.connect();
            }
        }
        if self.ticks.is_multiple_of(REPORT) && self.playing {
            self.report();
        }
    }
}
