//! The door Harbor on an iPhone knocks on, the one Harbor's TV apps have: it is found over Bonjour
//! (`_harbor-link._tcp`), reads a request and hands it to the page, which decides what the phone
//! may do (src/lib/tv-link) and answers. The same rules as android-tv/java/HarborLinkServer.java.

use axum::body::Bytes;
use axum::extract::{ConnectInfo, DefaultBodyLimit, State};
use axum::http::{header, HeaderMap, Method, StatusCode, Uri};
use axum::response::{IntoResponse, Response};
use mdns_sd::{ServiceDaemon, ServiceInfo};
use serde::Serialize;
use std::collections::HashMap;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::sync::{oneshot, Semaphore};
use tokio_util::sync::CancellationToken;

const SERVICE_TYPE: &str = "_harbor-link._tcp.local.";
const REQUEST_EVENT: &str = "harbor-link://request";
const MAX_BODY: usize = 128 * 1024;
/// Keeping choices in sync takes more room than a command.
const LARGE_BODY_PATHS: [&str; 2] = ["/remote/v1/sync", "/remote/v1/vault"];
const MAX_LARGE_BODY: usize = 512 * 1024;
const MAX_CONNECTIONS: usize = 24;
/// Installing extensions takes longest; the phone waits three minutes for it.
const ANSWER_TIMEOUT: Duration = Duration::from_secs(180);

#[derive(Clone, Serialize)]
pub struct LinkRequest {
    id: u64,
    method: String,
    path: String,
    query: String,
    authorization: String,
    body: String,
}

type Answer = (u16, String);
type Ask = Arc<dyn Fn(LinkRequest) + Send + Sync>;

#[derive(Clone)]
struct Door {
    ask: Ask,
    waiting: Arc<Mutex<HashMap<u64, oneshot::Sender<Answer>>>>,
    ids: Arc<AtomicU64>,
    room: Arc<Semaphore>,
}

struct Open {
    door: Door,
    closing: CancellationToken,
    advert: Option<(ServiceDaemon, String)>,
}

static OPEN: Mutex<Option<Open>> = Mutex::new(None);

#[derive(Serialize)]
pub struct LinkReady {
    port: u16,
    name: String,
}

fn is_local(address: IpAddr) -> bool {
    match address.to_canonical() {
        IpAddr::V4(v4) => v4.is_loopback() || v4.is_private() || v4.is_link_local(),
        // fe80::/10 and fc00::/7, the addresses for home use.
        IpAddr::V6(v6) => {
            let first = v6.segments()[0];
            v6.is_loopback() || first & 0xffc0 == 0xfe80 || first & 0xfe00 == 0xfc00
        }
    }
}

fn json(status: StatusCode, body: String) -> Response {
    let headers = [
        (header::CONTENT_TYPE, "application/json; charset=utf-8"),
        (header::CACHE_CONTROL, "no-store"),
    ];
    (status, headers, body).into_response()
}

fn refuse(status: StatusCode, error: &str) -> Response {
    json(status, format!("{{\"error\":\"{error}\"}}"))
}

fn text(headers: &HeaderMap, name: header::HeaderName) -> &str {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
}

async fn serve(
    State(door): State<Door>,
    ConnectInfo(from): ConnectInfo<SocketAddr>,
    method: Method,
    uri: Uri,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    // Only the home network.
    if !is_local(from.ip()) {
        return refuse(StatusCode::FORBIDDEN, "forbidden");
    }
    // Browsers send Origin with anything a web page makes them post; the iPhone app never does.
    if headers.contains_key(header::ORIGIN) {
        return refuse(StatusCode::FORBIDDEN, "forbidden");
    }
    if method == Method::POST {
        let kind = text(&headers, header::CONTENT_TYPE).to_ascii_lowercase();
        if !kind.starts_with("application/json") {
            return refuse(StatusCode::UNSUPPORTED_MEDIA_TYPE, "send-json");
        }
    } else if method != Method::GET {
        return refuse(StatusCode::METHOD_NOT_ALLOWED, "method");
    }
    let Ok(_seat) = door.room.clone().try_acquire_owned() else {
        return refuse(StatusCode::SERVICE_UNAVAILABLE, "busy");
    };
    let Ok(body) = String::from_utf8(body.to_vec()) else {
        return refuse(StatusCode::BAD_REQUEST, "bad-json");
    };

    let id = door.ids.fetch_add(1, Ordering::Relaxed) + 1;
    let (answer, answered) = oneshot::channel();
    lock(&door.waiting).insert(id, answer);
    (door.ask)(LinkRequest {
        id,
        method: method.to_string(),
        path: uri.path().to_string(),
        query: uri.query().unwrap_or_default().to_string(),
        authorization: text(&headers, header::AUTHORIZATION).to_string(),
        body,
    });
    let given = tokio::time::timeout(ANSWER_TIMEOUT, answered).await;
    lock(&door.waiting).remove(&id);
    match given {
        Ok(Ok((status, body))) => {
            json(StatusCode::from_u16(status).unwrap_or(StatusCode::OK), body)
        }
        Ok(Err(_)) => refuse(StatusCode::SERVICE_UNAVAILABLE, "off"),
        Err(_) => refuse(StatusCode::GATEWAY_TIMEOUT, "timeout"),
    }
}

fn lock<T>(mutex: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(|held| held.into_inner())
}

/// Listens on the port a paired phone remembers, or on a free one.
async fn open_door(
    ask: Ask,
    preferred: u16,
    closing: CancellationToken,
) -> std::io::Result<(Door, u16)> {
    // `::` takes both kinds of address; a Mac with IPv6 off has only the other.
    let places = [preferred, 0].into_iter().flat_map(|port| {
        [
            SocketAddr::from((Ipv6Addr::UNSPECIFIED, port)),
            SocketAddr::from((Ipv4Addr::UNSPECIFIED, port)),
        ]
    });
    let listener = tokio::net::TcpListener::bind(&places.collect::<Vec<_>>()[..]).await?;
    let port = listener.local_addr()?.port();
    let door = Door {
        ask,
        waiting: Arc::default(),
        ids: Arc::default(),
        room: Arc::new(Semaphore::new(MAX_CONNECTIONS)),
    };
    let mut app = axum::Router::new();
    for path in LARGE_BODY_PATHS {
        app = app.route(
            path,
            axum::routing::any(serve).layer(DefaultBodyLimit::max(MAX_LARGE_BODY)),
        );
    }
    let app = app
        .fallback(serve)
        .layer(DefaultBodyLimit::max(MAX_BODY))
        .with_state(door.clone())
        .into_make_service_with_connect_info::<SocketAddr>();
    tokio::spawn(async move {
        tokio::select! {
            _ = closing.cancelled() => {}
            result = axum::serve(listener, app) => {
                if let Err(error) = result {
                    eprintln!("[phone-link] {error}");
                }
            }
        }
    });
    Ok((door, port))
}

/// The name in System Settings > Sharing; a Mac's host name is often just "Mac".
fn computer_name() -> String {
    #[cfg(target_os = "macos")]
    if let Ok(output) = std::process::Command::new("/usr/sbin/scutil")
        .args(["--get", "ComputerName"])
        .output()
    {
        let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
        if !name.is_empty() {
            return name;
        }
    }
    crate::harbor_lan::identity().name
}

fn advertise(id: &str, name: &str, port: u16) -> Result<(ServiceDaemon, String), String> {
    let daemon = ServiceDaemon::new().map_err(|e| e.to_string())?;
    let props = HashMap::from([
        ("id".to_string(), id.to_string()),
        ("name".to_string(), name.to_string()),
        ("api".to_string(), "1".to_string()),
        ("kind".to_string(), "mac".to_string()),
    ]);
    let host = format!("{}-link.local.", crate::harbor_lan::sanitize_host(name));
    let label: String = format!("Harbor {name}").chars().take(40).collect();
    let info = ServiceInfo::new(SERVICE_TYPE, &label, &host, (), port, props)
        .map_err(|e| e.to_string())?
        .enable_addr_auto();
    let fullname = info.get_fullname().to_string();
    daemon.register(info).map_err(|e| e.to_string())?;
    Ok((daemon, fullname))
}

fn shut() {
    let Some(open) = lock(&OPEN).take() else {
        return;
    };
    open.closing.cancel();
    // Whoever still waits hears that the link is off.
    lock(&open.door.waiting).clear();
    if let Some((daemon, fullname)) = open.advert {
        let _ = daemon.unregister(&fullname);
        let _ = daemon.shutdown();
    }
}

#[tauri::command]
pub async fn phone_link_start(app: AppHandle, id: String, port: u16) -> Result<LinkReady, String> {
    shut();
    let name = computer_name();
    let closing = CancellationToken::new();
    let ask: Ask = Arc::new(move |request| {
        // The main window alone: a request carries the phone's token.
        let _ = app.emit_to("main", REQUEST_EVENT, request);
    });
    let (door, port) = open_door(ask, port, closing.clone())
        .await
        .map_err(|e| e.to_string())?;
    let advert = advertise(&id, &name, port)
        .map_err(|error| eprintln!("[phone-link] not announced: {error}"))
        .ok();
    *lock(&OPEN) = Some(Open {
        door,
        closing,
        advert,
    });
    Ok(LinkReady { port, name })
}

#[tauri::command]
pub fn phone_link_stop() {
    shut();
}

#[tauri::command]
pub fn phone_link_reply(id: u64, status: u16, body: String) {
    let waiting = lock(&OPEN).as_ref().map(|open| open.door.waiting.clone());
    if let Some(answer) = waiting.and_then(|waiting| lock(&waiting).remove(&id)) {
        let _ = answer.send((status, body));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    async fn door() -> (String, CancellationToken) {
        let closing = CancellationToken::new();
        let slot: Arc<Mutex<Option<Door>>> = Arc::default();
        let answering = slot.clone();
        let ask: Ask = Arc::new(move |request: LinkRequest| {
            let door = lock(&answering).clone().unwrap();
            let sender = lock(&door.waiting).remove(&request.id).unwrap();
            let body = serde_json::to_string(&request).unwrap();
            sender.send((202, body)).unwrap();
        });
        let (door, port) = open_door(ask, 0, closing.clone()).await.unwrap();
        *lock(&slot) = Some(door);
        (format!("http://127.0.0.1:{port}/remote/v1"), closing)
    }

    #[tokio::test]
    async fn passes_a_request_on_and_its_answer_back() {
        let (base, closing) = door().await;
        let reply = reqwest::Client::new()
            .post(format!("{base}/command?wait=1"))
            .header("authorization", "Bearer abc")
            .header("content-type", "application/json")
            .body("{\"command\":\"play\"}")
            .send()
            .await
            .unwrap();
        assert_eq!(reply.status(), 202);
        let seen: serde_json::Value = reply.json().await.unwrap();
        assert_eq!(seen["path"], "/remote/v1/command");
        assert_eq!(seen["query"], "wait=1");
        assert_eq!(seen["authorization"], "Bearer abc");
        assert_eq!(seen["body"], "{\"command\":\"play\"}");
        closing.cancel();
    }

    #[tokio::test]
    async fn only_syncing_takes_a_larger_body() {
        let (base, closing) = door().await;
        let client = reqwest::Client::new();
        let send = |path: &str, length: usize, origin: bool| {
            let request = client
                .post(format!("{base}{path}"))
                .header("content-type", "application/json")
                .body("x".repeat(length));
            if origin {
                request.header("origin", "http://page.example").send()
            } else {
                request.send()
            }
        };
        for path in ["/sync", "/vault"] {
            assert_eq!(send(path, MAX_BODY + 1, false).await.unwrap().status(), 202);
            assert_eq!(send(path, 10, true).await.unwrap().status(), 403);
            assert_eq!(send(path, MAX_LARGE_BODY + 1, false).await.unwrap().status(), 413);
        }
        assert_eq!(send("/open", MAX_BODY + 1, false).await.unwrap().status(), 413);
        closing.cancel();
    }

    #[tokio::test]
    async fn turns_web_pages_forms_and_large_bodies_away() {
        let (base, closing) = door().await;
        let client = reqwest::Client::new();
        let post = |kind: &'static str| {
            client
                .post(format!("{base}/open"))
                .header("content-type", kind)
        };
        let page = client.get(format!("{base}/info")).header("origin", "null");
        assert_eq!(page.send().await.unwrap().status(), 403);
        let form = post("text/plain").body("{}");
        assert_eq!(form.send().await.unwrap().status(), 415);
        let large = post("application/json").body("x".repeat(MAX_BODY + 1));
        assert_eq!(large.send().await.unwrap().status(), 413);
        let other = client.delete(format!("{base}/info"));
        assert_eq!(other.send().await.unwrap().status(), 405);
        closing.cancel();
    }

    #[test]
    fn only_the_home_network_gets_in() {
        for local in [
            "127.0.0.1",
            "192.168.1.4",
            "10.0.0.9",
            "169.254.3.3",
            "fe80::1",
            "fd00::2",
        ] {
            assert!(is_local(local.parse().unwrap()), "{local}");
        }
        for far in ["8.8.8.8", "100.64.0.1", "2001:4860::1", "::ffff:8.8.8.8"] {
            assert!(!is_local(far.parse().unwrap()), "{far}");
        }
    }
}
