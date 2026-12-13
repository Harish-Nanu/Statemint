//! Google sign-in for Drive sync on the desktop (plan N1).
//!
//! The browser opens Google's sign-in page, which sends the person back to a
//! one-off address on this computer (http://127.0.0.1:<port>). The code it
//! carries is swapped for tokens here, where the client secret is kept. The
//! client id and secret are built in from the GOOGLE_DESKTOP_CLIENT_ID and
//! GOOGLE_DESKTOP_CLIENT_SECRET environment variables (GitHub secrets in CI).

use std::collections::HashMap;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::time::{Duration, Instant};
use tauri_plugin_opener::OpenerExt;

const CLIENT_ID: Option<&str> = option_env!("GOOGLE_DESKTOP_CLIENT_ID");
const CLIENT_SECRET: Option<&str> = option_env!("GOOGLE_DESKTOP_CLIENT_SECRET");
const SCOPE: &str = "https://www.googleapis.com/auth/drive.file";
const WAIT: Duration = Duration::from_secs(300);

const PAGE_DONE: &str = "<!doctype html><meta charset=utf-8><title>Statemint</title>\
<body style=\"font-family:system-ui,sans-serif;padding:48px;color:#18181b;background:#fafaf7\">\
<h2 style=\"font-weight:500\">Signed in</h2><p>You can close this tab and go back to Statemint.</p>";
const PAGE_FAILED: &str = "<!doctype html><meta charset=utf-8><title>Statemint</title>\
<body style=\"font-family:system-ui,sans-serif;padding:48px;color:#18181b;background:#fafaf7\">\
<h2 style=\"font-weight:500\">Not signed in</h2><p>Close this tab and try again in Statemint.</p>";

fn client() -> Result<(&'static str, &'static str), String> {
    match (CLIENT_ID, CLIENT_SECRET) {
        (Some(id), Some(secret)) if !id.is_empty() && !secret.is_empty() => Ok((id, secret)),
        _ => Err("not-configured".into()),
    }
}

fn encode(text: &str) -> String {
    text.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                (b as char).to_string()
            }
            _ => format!("%{b:02X}"),
        })
        .collect()
}

fn decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => out.push(b' '),
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(v) => {
                        out.push(v);
                        i += 2;
                    }
                    Err(_) => out.push(b'%'),
                }
            }
            b => out.push(b),
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let _ = write!(
        stream,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.flush();
}

/// Waits for the browser to come back with `?code=...&state=...`.
fn wait_for_code(listener: TcpListener, state: &str) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let deadline = Instant::now() + WAIT;
    loop {
        if Instant::now() > deadline {
            return Err("timeout".into());
        }
        let mut stream = match listener.accept() {
            Ok((stream, _)) => stream,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(150));
                continue;
            }
            Err(e) => return Err(e.to_string()),
        };
        let _ = stream.set_nonblocking(false);
        let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
        let mut buffer = [0u8; 8192];
        let read = stream.read(&mut buffer).unwrap_or(0);
        let request = String::from_utf8_lossy(&buffer[..read]).into_owned();
        let target = request.split_whitespace().nth(1).unwrap_or("");
        let query = target.split_once('?').map(|(_, q)| q).unwrap_or("");
        let mut values: HashMap<&str, String> = HashMap::new();
        for pair in query.split('&') {
            let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
            values.insert(key, decode(value));
        }
        let code = values.get("code").cloned();
        let error = values.get("error").cloned();
        if code.is_none() && error.is_none() {
            // Something else, such as the browser asking for a favicon.
            respond(&mut stream, "404 Not Found", "");
            continue;
        }
        let state_ok = values.get("state").map(String::as_str) == Some(state);
        match (code, state_ok) {
            (Some(code), true) => {
                respond(&mut stream, "200 OK", PAGE_DONE);
                return Ok(code);
            }
            _ => {
                respond(&mut stream, "200 OK", PAGE_FAILED);
                return Err(error.unwrap_or_else(|| "state".into()));
            }
        }
    }
}

#[derive(serde::Serialize)]
pub struct Authorized {
    code: String,
    redirect_uri: String,
}

/// Opens Google's sign-in in the browser and waits for it to come back.
#[tauri::command]
pub async fn google_authorize(
    app: tauri::AppHandle,
    challenge: String,
    state: String,
) -> Result<Authorized, String> {
    let (client_id, _) = client()?;
    let listener = TcpListener::bind("127.0.0.1:0").map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}");
    let url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&code_challenge={}&code_challenge_method=S256&state={}&access_type=offline&prompt=consent",
        encode(client_id),
        encode(&redirect_uri),
        encode(SCOPE),
        encode(&challenge),
        encode(&state)
    );
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|e| e.to_string())?;
    let code = tauri::async_runtime::spawn_blocking(move || wait_for_code(listener, &state))
        .await
        .map_err(|e| e.to_string())??;
    Ok(Authorized { code, redirect_uri })
}

/// Posts to Google's token endpoint with the client id and secret added; returns the JSON reply.
#[tauri::command]
pub async fn google_token(params: HashMap<String, String>) -> Result<String, String> {
    let (client_id, client_secret) = client()?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut form: Vec<(&str, &str)> = params
            .iter()
            .map(|(k, v)| (k.as_str(), v.as_str()))
            .collect();
        form.push(("client_id", client_id));
        form.push(("client_secret", client_secret));
        match ureq::post("https://oauth2.googleapis.com/token").send_form(&form) {
            Ok(response) => response.into_string().map_err(|e| e.to_string()),
            Err(ureq::Error::Status(_, response)) => Err(response.into_string().unwrap_or_default()),
            Err(e) => Err(format!("network: {e}")),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Gives up Statemint's access (sign out).
#[tauri::command]
pub async fn google_revoke(token: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let _ = ureq::post("https://oauth2.googleapis.com/revoke")
            .send_form(&[("token", token.as_str())]);
    })
    .await
    .map_err(|e| e.to_string())
}
