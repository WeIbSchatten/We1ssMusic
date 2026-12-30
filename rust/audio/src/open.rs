//! Opens a file of this computer or an address, and prepares it for the output.

use std::fs::File;
use std::io::{BufReader, Read, Seek};
use std::path::{Path, PathBuf};

use rodio::Decoder;
use stream_download::storage::temp::TempStorageProvider;
use stream_download::{Settings, StreamDownload};

use crate::Source;
use crate::feed::{Feed, Trim};

/// ffmpeg's AAC encoder begins with this much silence, and the reader of MP4 does not leave it out.
const AAC_HEAD: u64 = 1024;

pub async fn open(source: &Source) -> Result<Feed, String> {
    let (trim, gain, hint) = (trim(source), gain(source.gain_db), hint(&source.url));
    if source.url.starts_with("http://") || source.url.starts_with("https://") {
        let url = source.url.parse().map_err(|_| "bad address".to_owned())?;
        let reader = StreamDownload::new_http(url, TempStorageProvider::new(), Settings::default()).await.map_err(|e| e.to_string())?;
        let length = reader.content_length();
        return ready(reader, length, hint, trim, gain).await;
    }
    let path = PathBuf::from(source.url.strip_prefix("file://").unwrap_or(&source.url));
    let file = File::open(&path).map_err(|e| e.to_string())?;
    let length = file.metadata().map(|m| m.len()).ok();
    ready(BufReader::new(file), length, hint, trim, gain).await
}

/// Reading the head of a file may wait for the network, so it happens away from the async threads.
async fn ready<R: Read + Seek + Send + Sync + 'static>(
    reader: R,
    length: Option<u64>,
    hint: Option<&'static str>,
    trim: Trim,
    gain: f32,
) -> Result<Feed, String> {
    let work = move || {
        let mut builder = Decoder::builder().with_data(reader).with_gapless(true).with_seekable(length.is_some());
        if let Some(length) = length {
            builder = builder.with_byte_len(length);
        }
        if let Some(hint) = hint {
            builder = builder.with_hint(hint);
        }
        let decoder = builder.build().map_err(|e| e.to_string())?;
        Feed::new(decoder, trim, gain).map_err(|e| e.to_string())
    };
    tokio::task::spawn_blocking(work).await.map_err(|e| e.to_string())?
}

fn extension(url: &str) -> Option<String> {
    let path = url.split(['?', '#']).next()?;
    Some(Path::new(path).extension()?.to_str()?.to_ascii_lowercase())
}

fn hint(url: &str) -> Option<&'static str> {
    match extension(url)?.as_str() {
        "m4a" | "mp4" => Some("m4a"),
        "mp3" => Some("mp3"),
        "flac" => Some("flac"),
        "ogg" => Some("ogg"),
        "wav" => Some("wav"),
        _ => None,
    }
}

fn trim(source: &Source) -> Trim {
    if extension(&source.url).as_deref() == Some("m4a") {
        Trim { head_frames: AAC_HEAD, total_ms: source.duration_ms }
    } else {
        Trim::default()
    }
}

/// Loud recordings are turned down; quiet ones are left alone, because more would distort them.
fn gain(db: f32) -> f32 {
    10_f32.powf(db.min(0.0) / 20.0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    fn source(url: &str, duration_ms: u64) -> Source {
        Source {
            qid: "q".into(),
            url: url.into(),
            gain_db: 0.0,
            duration_ms,
            title: String::new(),
            artist: String::new(),
            album: String::new(),
            artwork: None,
        }
    }

    /// The fixture is made as the server makes files: one second of a steady tone, AAC.
    #[tokio::test]
    async fn two_aac_files_join_without_a_gap() {
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/tests/tone.m4a");
        let feed = open(&source(path, 1000)).await.unwrap();
        let (mut out, limit) = (Vec::new(), Instant::now() + Duration::from_secs(10));
        let mut samples = feed.source();
        while Instant::now() < limit {
            let Some(sample) = samples.next() else { break };
            if !feed.starving() {
                out.push(sample);
            }
        }
        assert_eq!(out.len(), 44_100 * 2);
        let loud = |part: &[f32]| part.iter().fold(0.0_f32, |m, s| m.max(s.abs()));
        assert!(loud(&out[..400]) > 0.1, "silence at the start: {}", loud(&out[..400]));
        assert!(loud(&out[out.len() - 400..]) > 0.1, "silence at the end");
    }

    #[tokio::test]
    async fn missing_and_broken_files_are_errors() {
        assert!(open(&source("/no/such/file.m4a", 0)).await.is_err());
        let path = concat!(env!("CARGO_MANIFEST_DIR"), "/Cargo.toml");
        assert!(open(&source(path, 0)).await.is_err());
    }

    #[test]
    fn hints_and_gain() {
        assert_eq!(hint("https://x/high.m4a?X-Sig=a.mp3"), Some("m4a"));
        assert_eq!(hint("https://x/original?sig"), None);
        assert!((gain(-6.0) - 0.501).abs() < 0.001 && gain(6.0) == 1.0);
    }
}
