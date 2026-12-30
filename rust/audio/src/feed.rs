//! A track decoded ahead of time. The sound card only takes ready samples and never waits for the network.

use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, Sender, SyncSender, TryRecvError, TrySendError, channel, sync_channel};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use rodio::{ChannelCount, Sample, SampleRate, Source};

const CHUNK_FRAMES: usize = 2048;
const AHEAD: usize = 200; // chunks: about nine seconds

struct Chunk {
    epoch: u64,
    samples: Vec<Sample>,
    last: bool,
}

#[derive(Default)]
struct Shared {
    /// Grows with every jump; samples of earlier epochs are thrown away.
    epoch: AtomicU64,
    base_ms: AtomicU64,
    frames: AtomicU64,
    started: AtomicBool,
    ended: AtomicBool,
    starving: AtomicBool,
    failure: Mutex<Option<String>>,
}

pub struct Feed {
    shared: Arc<Shared>,
    chunks: Arc<Mutex<Receiver<Chunk>>>,
    jumps: Sender<(u64, u64)>,
    channels: ChannelCount,
    rate: SampleRate,
    gain: Sample,
}

/// What to leave out so that tracks of one album join: the silence an encoder adds at both ends.
#[derive(Clone, Copy, Default)]
pub struct Trim {
    pub head_frames: u64,
    pub total_ms: u64, // 0: until the end
}

impl Feed {
    pub fn new<S: Source + Send + 'static>(source: S, trim: Trim, gain: Sample) -> std::io::Result<Self> {
        let (channels, rate) = (source.channels(), source.sample_rate());
        let (out, chunks) = sync_channel(AHEAD);
        let (jumps, orders) = channel();
        let shared = Arc::new(Shared::default());
        let state = shared.clone();
        std::thread::Builder::new().name("decode".into()).spawn(move || decode(source, trim, &out, &orders, &state))?;
        Ok(Self { shared, chunks: Arc::new(Mutex::new(chunks)), jumps, channels, rate, gain })
    }

    /// A view for the output. After the device has changed a new one goes on from the same place.
    pub fn source(&self) -> FeedSource {
        FeedSource {
            shared: self.shared.clone(),
            chunks: self.chunks.clone(),
            channels: self.channels,
            rate: self.rate,
            gain: self.gain,
            samples: Vec::new().into_iter(),
            silence: 0,
            count: 0,
        }
    }
    pub fn seek(&self, ms: u64) {
        let epoch = self.shared.epoch.load(Ordering::Acquire) + 1;
        self.shared.base_ms.store(ms, Ordering::Release);
        self.shared.frames.store(0, Ordering::Release);
        self.shared.epoch.store(epoch, Ordering::Release);
        let _ = self.jumps.send((epoch, ms));
    }
    pub fn position_ms(&self) -> u64 {
        self.shared.base_ms.load(Ordering::Acquire) + self.shared.frames.load(Ordering::Acquire) * 1000 / u64::from(self.rate.get())
    }
    pub fn started(&self) -> bool {
        self.shared.started.load(Ordering::Acquire)
    }
    pub fn ended(&self) -> bool {
        self.shared.ended.load(Ordering::Acquire)
    }
    pub fn starving(&self) -> bool {
        self.shared.starving.load(Ordering::Acquire)
    }
    pub fn failure(&self) -> Option<String> {
        self.shared.failure.lock().unwrap_or_else(PoisonError::into_inner).clone()
    }
}

fn decode<S: Source>(mut source: S, trim: Trim, out: &SyncSender<Chunk>, orders: &Receiver<(u64, u64)>, state: &Shared) {
    let (channels, rate) = (usize::from(source.channels().get()), u64::from(source.sample_rate().get()));
    let head = trim.head_frames;
    let total = if trim.total_ms == 0 { u64::MAX } else { trim.total_ms * rate / 1000 };
    source.by_ref().take(head as usize * channels).for_each(drop);
    let (mut epoch, mut frame, mut finished) = (0, 0_u64, false);
    loop {
        // While everything is decoded the thread sleeps here, in case the person jumps back.
        let order = if finished {
            match orders.recv() {
                Ok(order) => Some(order),
                Err(_) => return,
            }
        } else {
            match orders.try_recv() {
                Ok(order) => Some(order),
                Err(TryRecvError::Empty) => None,
                Err(TryRecvError::Disconnected) => return,
            }
        };
        if let Some((number, ms)) = orders.try_iter().last().or(order) {
            epoch = number;
            frame = (ms * rate / 1000).min(total);
            let at = Duration::from_secs_f64((frame + head) as f64 / rate as f64);
            if let Err(err) = source.try_seek(at) {
                *state.failure.lock().unwrap_or_else(PoisonError::into_inner) = Some(err.to_string());
            }
        }
        let room = (total - frame).min(CHUNK_FRAMES as u64) as usize * channels;
        let mut samples: Vec<Sample> = source.by_ref().take(room).collect();
        samples.truncate(samples.len() / channels * channels);
        frame += (samples.len() / channels) as u64;
        finished = samples.len() < room || frame >= total;
        let mut chunk = Chunk { epoch, samples, last: finished };
        loop {
            match out.try_send(chunk) {
                Ok(()) => break,
                Err(TrySendError::Disconnected(_)) => return,
                Err(TrySendError::Full(back)) => {
                    // A jump makes this chunk useless: leave at once to obey it.
                    if state.epoch.load(Ordering::Acquire) != epoch {
                        finished = false;
                        break;
                    }
                    chunk = back;
                    std::thread::sleep(Duration::from_millis(15));
                }
            }
        }
    }
}

pub struct FeedSource {
    shared: Arc<Shared>,
    chunks: Arc<Mutex<Receiver<Chunk>>>,
    channels: ChannelCount,
    rate: SampleRate,
    gain: Sample,
    samples: std::vec::IntoIter<Sample>,
    silence: usize,
    count: usize,
}

impl Iterator for FeedSource {
    type Item = Sample;

    fn next(&mut self) -> Option<Sample> {
        // Silence comes in whole frames, or left and right would change places.
        if self.silence > 0 {
            self.silence -= 1;
            return Some(0.0);
        }
        loop {
            if let Some(sample) = self.samples.next() {
                self.count += 1;
                if self.count == usize::from(self.channels.get()) {
                    self.count = 0;
                    self.shared.frames.fetch_add(1, Ordering::AcqRel);
                }
                return Some(sample * self.gain);
            }
            let chunk = self.chunks.lock().unwrap_or_else(PoisonError::into_inner).try_recv();
            match chunk {
                Ok(chunk) if chunk.epoch != self.shared.epoch.load(Ordering::Acquire) => {}
                Ok(chunk) => {
                    self.shared.starving.store(false, Ordering::Release);
                    self.shared.started.store(true, Ordering::Release);
                    if chunk.last && chunk.samples.is_empty() {
                        self.shared.ended.store(true, Ordering::Release);
                        return None;
                    }
                    self.samples = chunk.samples.into_iter();
                    if chunk.last {
                        // The end is marked when these last samples are gone.
                        self.shared.ended.store(false, Ordering::Release);
                        self.chunks = finished();
                    }
                }
                Err(TryRecvError::Disconnected) => {
                    self.shared.ended.store(true, Ordering::Release);
                    return None;
                }
                Err(TryRecvError::Empty) => {
                    self.shared.starving.store(true, Ordering::Release);
                    self.silence = usize::from(self.channels.get()) - 1;
                    return Some(0.0);
                }
            }
        }
    }
}

/// A queue that is already over.
fn finished() -> Arc<Mutex<Receiver<Chunk>>> {
    Arc::new(Mutex::new(channel().1))
}

impl Source for FeedSource {
    fn current_span_len(&self) -> Option<usize> {
        None
    }
    fn channels(&self) -> ChannelCount {
        self.channels
    }
    fn sample_rate(&self) -> SampleRate {
        self.rate
    }
    fn total_duration(&self) -> Option<Duration> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::num::NonZero;
    use std::time::Instant;

    const RATE: u32 = 48_000;

    /// Every sample tells where it comes from: the left channel is the frame, the right one its negative.
    struct Ruler {
        at: usize,
        frames: usize,
        slow: Duration,
    }
    impl Iterator for Ruler {
        type Item = Sample;
        fn next(&mut self) -> Option<Sample> {
            if self.at >= self.frames * 2 {
                return None;
            }
            if self.at.is_multiple_of(20_000) && !self.slow.is_zero() {
                std::thread::sleep(self.slow);
            }
            let frame = (self.at / 2) as Sample;
            self.at += 1;
            Some(if self.at % 2 == 1 { frame } else { -frame })
        }
    }
    impl Source for Ruler {
        fn current_span_len(&self) -> Option<usize> {
            None
        }
        fn channels(&self) -> ChannelCount {
            NonZero::new(2).unwrap()
        }
        fn sample_rate(&self) -> SampleRate {
            NonZero::new(RATE).unwrap()
        }
        fn total_duration(&self) -> Option<Duration> {
            None
        }
        fn try_seek(&mut self, to: Duration) -> Result<(), rodio::source::SeekError> {
            self.at = (to.as_secs_f64() * f64::from(RATE)).round() as usize * 2;
            Ok(())
        }
    }

    fn feed(frames: usize, trim: Trim) -> Feed {
        Feed::new(Ruler { at: 0, frames, slow: Duration::ZERO }, trim, 1.0).unwrap()
    }

    /// Takes n frames as the sound card would, waiting while there is nothing yet.
    fn take(feed: &Feed, source: &mut FeedSource, n: usize) -> Vec<Sample> {
        let (mut out, limit) = (Vec::new(), Instant::now() + Duration::from_secs(10));
        while out.len() < n && Instant::now() < limit {
            let Some(left) = source.next() else { break };
            let right = source.next().expect("half a frame");
            if feed.starving() {
                assert_eq!((left, right), (0.0, 0.0));
                std::thread::yield_now();
                continue;
            }
            assert_eq!(left, -right, "left and right changed places");
            out.push(left);
        }
        out
    }

    #[test]
    fn plays_everything_once_and_ends() {
        let feed = feed(100_000, Trim::default());
        let mut source = feed.source();
        let got = take(&feed, &mut source, usize::MAX);
        assert_eq!(got.len(), 100_000);
        assert!(got.iter().enumerate().all(|(i, s)| *s == i as Sample));
        assert!(feed.ended() && feed.started());
        assert_eq!(feed.position_ms(), 100_000 * 1000 / 48_000);
    }

    #[test]
    fn trims_what_the_encoder_added() {
        let feed = feed(100_000, Trim { head_frames: 1024, total_ms: 1000 });
        let mut source = feed.source();
        let got = take(&feed, &mut source, usize::MAX);
        assert_eq!((got.len(), got[0], got[47_999]), (48_000, 1024.0, 49_023.0));
    }

    #[test]
    fn jumps_forward_and_back() {
        let feed = feed(48_000 * 60, Trim { head_frames: 1000, total_ms: 0 });
        let mut source = feed.source();
        take(&feed, &mut source, 5000);
        for ms in [30_000, 1_000, 59_000] {
            feed.seek(ms);
            assert_eq!(feed.position_ms(), ms);
            let got = take(&feed, &mut source, 6000);
            // The chunk in hand may still sound; then comes exactly the asked place.
            let want = (ms * 48 + 1000) as Sample;
            assert!(got.contains(&want), "{ms}: starts with {}", got[0]);
            assert!(feed.position_ms() - ms < 200);
        }
    }

    #[test]
    fn a_new_device_goes_on_from_the_same_place() {
        let feed = feed(48_000 * 10, Trim::default());
        let mut first = feed.source();
        take(&feed, &mut first, 2048 * 3);
        drop(first);
        let mut second = feed.source();
        assert_eq!(take(&feed, &mut second, 1)[0], 2048.0 * 3.0);
    }

    #[test]
    fn a_slow_source_gives_silence_instead_of_blocking() {
        let feed = Feed::new(Ruler { at: 0, frames: 30_000, slow: Duration::from_millis(80) }, Trim::default(), 1.0).unwrap();
        let mut source = feed.source();
        let began = Instant::now();
        assert_eq!((source.next(), source.next()), (Some(0.0), Some(0.0)));
        assert!(began.elapsed() < Duration::from_millis(40), "the sound card had to wait");
        assert!(feed.starving());
        assert_eq!(take(&feed, &mut source, usize::MAX).len(), 30_000);
    }
}
