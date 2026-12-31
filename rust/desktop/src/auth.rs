//! The way back from the browser after signing in with Google or Apple: a tiny page on this computer only.

use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::async_runtime::JoinHandle;
use tauri::{AppHandle, Emitter, State};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const WAIT: Duration = Duration::from_secs(600);

/// The sign-in that waits for the browser. A new one takes the place of the last.
#[derive(Default)]
pub struct Waiting(Mutex<Option<JoinHandle<()>>>);

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Answer {
    ticket: Option<String>,
}

/// Starts to listen and tells the port. The answer comes as the event "auth".
#[tauri::command]
pub async fn auth_listen(handle: AppHandle, waiting: State<'_, Waiting>) -> Result<u16, String> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let work = tauri::async_runtime::spawn(async move {
        if let Ok(answer) = tokio::time::timeout(WAIT, wait(listener)).await {
            crate::show(&handle);
            let _ = handle.emit("auth", answer);
        }
    });
    if let Ok(mut last) = waiting.0.lock()
        && let Some(old) = last.replace(work)
    {
        old.abort();
    }
    Ok(port)
}

async fn wait(listener: TcpListener) -> Answer {
    loop {
        if let Ok((stream, _)) = listener.accept().await
            && let Ok(Some(answer)) = tokio::time::timeout(Duration::from_secs(5), serve(stream)).await
        {
            return answer;
        }
    }
}

async fn serve(mut stream: TcpStream) -> Option<Answer> {
    let mut head = Vec::new();
    let mut part = [0u8; 2048];
    while !head.windows(4).any(|w| w == b"\r\n\r\n") && head.len() < 16 * 1024 {
        match stream.read(&mut part).await {
            Ok(n) if n > 0 => head.extend_from_slice(&part[..n]),
            _ => break,
        }
    }
    let answer = parse(&String::from_utf8_lossy(&head));
    let (status, text) = match &answer {
        Some(Answer { ticket: Some(_) }) => ("200 OK", "Готово, вернитесь в We1ssMusic.<br>Done, go back to We1ssMusic."),
        Some(_) => ("200 OK", "Вход не завершён. Вернитесь в We1ssMusic.<br>The sign-in was not finished. Go back to We1ssMusic."),
        None => ("404 Not Found", ""),
    };
    let page = format!(
        "<!DOCTYPE html><meta charset=\"utf-8\"><title>We1ssMusic</title><body style=\"font:18px/1.6 sans-serif;text-align:center;margin-top:20vh;color:#dfe8ff;background:#070b14\">{text}"
    );
    let reply = format!(
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{page}",
        page.len()
    );
    let _ = stream.write_all(reply.as_bytes()).await;
    let _ = stream.shutdown().await;
    answer
}

/// Reads the first line of the request. Browsers also ask for an icon, and that is no answer.
fn parse(head: &str) -> Option<Answer> {
    let address = head.strip_prefix("GET ")?.split(' ').next()?;
    let query = address.strip_prefix("/auth?")?;
    let value = |name: &str| query.split('&').find_map(|pair| pair.strip_prefix(name)?.strip_prefix('='));
    if value("error").is_some() {
        return Some(Answer::default());
    }
    let ticket = value("ticket")?;
    let clean = !ticket.is_empty() && ticket.len() < 200 && ticket.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_');
    clean.then(|| Answer { ticket: Some(ticket.into()) })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_answer_of_the_server_counts() {
        let ticket = |t: &str| Some(Answer { ticket: Some(t.into()) });
        assert_eq!(parse("GET /auth?ticket=aB-_9 HTTP/1.1\r\n\r\n"), ticket("aB-_9"));
        assert_eq!(parse("GET /auth?error=cancelled HTTP/1.1\r\n\r\n"), Some(Answer::default()));
        for other in [
            "GET /favicon.ico HTTP/1.1",
            "GET /auth HTTP/1.1",
            "GET /auth?ticket= HTTP/1.1",
            "GET /auth?ticket=<b> HTTP/1.1",
            "POST /auth?ticket=a HTTP/1.1",
            "",
        ] {
            assert_eq!(parse(other), None, "{other}");
        }
    }

    #[tokio::test]
    async fn the_browser_gets_a_page_and_the_program_the_ticket() {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.expect("a free port");
        let at = listener.local_addr().expect("an address");
        let waiting = tokio::spawn(wait(listener));
        let ask = async |line: &str| {
            let mut s = TcpStream::connect(at).await.expect("connected");
            s.write_all(format!("{line} HTTP/1.1\r\nHost: x\r\n\r\n").as_bytes()).await.expect("sent");
            let mut out = String::new();
            s.read_to_string(&mut out).await.expect("an answer");
            out
        };
        assert!(ask("GET /favicon.ico").await.starts_with("HTTP/1.1 404"));
        assert!(ask("GET /auth?ticket=abc").await.contains("We1ssMusic"));
        assert_eq!(waiting.await.expect("done"), Answer { ticket: Some("abc".into()) });
    }
}
