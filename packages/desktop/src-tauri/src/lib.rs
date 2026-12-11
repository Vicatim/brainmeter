//! brainmeter desktop: starts the bundled server (a `bun build --compile` binary) on a free
//! local port, shows a loading page until `/api/health` answers, then points the window at it.
//! The server holds a pipe to our stdin and exits when the app goes away; on a normal quit we
//! also kill it explicitly.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant};

use tauri::{AppHandle, Manager, RunEvent, Url, WebviewUrl, WebviewWindowBuilder};

/// The server can index a large folder before it answers, so give it time.
const START_TIMEOUT: Duration = Duration::from_secs(180);

struct Server(Mutex<Option<Child>>);

/// The usual brainmeter port when it is free (the Obsidian plugin and MCP setups expect it),
/// otherwise any free port.
const PREFERRED_PORT: u16 = 8787;

fn free_port() -> std::io::Result<u16> {
    if let Ok(l) = TcpListener::bind(("127.0.0.1", PREFERRED_PORT)) {
        drop(l);
        if !healthy(PREFERRED_PORT) {
            return Ok(PREFERRED_PORT);
        }
    }
    Ok(TcpListener::bind("127.0.0.1:0")?.local_addr()?.port())
}

fn healthy(port: u16) -> bool {
    let addr = SocketAddr::from(([127, 0, 0, 1], port));
    let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) else {
        return false;
    };
    let _ = s.set_read_timeout(Some(Duration::from_secs(2)));
    let req = format!("GET /api/health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if s.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut buf = [0u8; 12];
    matches!(s.read_exact(&mut buf), Ok(()) if &buf[9..12] == b"200")
}

/// GUI apps start without the login shell's PATH (macOS Finder, Linux desktop launchers),
/// so `claude`, `ollama` and friends would not be found. Add the usual install locations.
fn extended_path() -> std::ffi::OsString {
    let home = PathBuf::from(std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).unwrap_or_default());
    let mut parts: Vec<PathBuf> = std::env::var_os("PATH")
        .map(|p| std::env::split_paths(&p).filter(|p| !p.as_os_str().is_empty()).collect())
        .unwrap_or_default();
    let mut extra: Vec<PathBuf> = vec![home.join(".local").join("bin"), home.join(".bun").join("bin"), home.join(".claude").join("local")];
    if cfg!(windows) {
        if let Some(local) = std::env::var_os("LOCALAPPDATA").map(PathBuf::from) {
            extra.push(local.join("Programs").join("Ollama"));
        }
        if let Some(roaming) = std::env::var_os("APPDATA").map(PathBuf::from) {
            extra.push(roaming.join("npm"));
        }
    } else {
        extra.splice(0..0, ["/opt/homebrew/bin", "/usr/local/bin"].map(PathBuf::from));
        extra.extend(["/usr/bin", "/bin"].map(PathBuf::from));
    }
    for e in extra {
        if !parts.contains(&e) {
            parts.push(e);
        }
    }
    std::env::join_paths(parts).unwrap_or_else(|_| std::env::var_os("PATH").unwrap_or_default())
}

fn sidecar_path() -> std::io::Result<PathBuf> {
    let exe = std::env::current_exe()?;
    let dir = exe.parent().ok_or_else(|| std::io::Error::other("no exe dir"))?;
    let name = if cfg!(windows) { "brainmeter-server.exe" } else { "brainmeter-server" };
    Ok(dir.join(name))
}

fn start_server(app: &AppHandle, port: u16) -> Result<Child, String> {
    let resources = app.path().resource_dir().map_err(|e| e.to_string())?.join("resources");
    let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
    let logs = app.path().app_log_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&data).map_err(|e| e.to_string())?;
    fs::create_dir_all(&logs).map_err(|e| e.to_string())?;
    let log = File::create(logs.join("server.log")).map_err(|e| e.to_string())?;
    let log_err = log.try_clone().map_err(|e| e.to_string())?;
    let bin = sidecar_path().map_err(|e| e.to_string())?;
    let mut cmd = Command::new(&bin);
    #[cfg(windows)]
    {
        // no console window for the server next to the app
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    cmd.current_dir(&data)
        .env("PORT", port.to_string())
        .env("HOST", "127.0.0.1")
        .env("NODE_ENV", "production")
        .env("BRAIN_RESOURCES", &resources)
        .env("BRAIN_DB", data.join("brain.sqlite"))
        .env("BRAIN_EXIT_WITH_STDIN", "1")
        .env("BRAIN_INDEX_IN_BACKGROUND", "1")
        .env("PATH", extended_path())
        .stdin(Stdio::piped())
        .stdout(Stdio::from(log))
        .stderr(Stdio::from(log_err))
        .spawn()
        .map_err(|e| format!("{}: {e}", bin.display()))
}

fn show_error(app: &AppHandle, msg: &str) {
    if let Some(w) = app.get_webview_window("main") {
        let js = format!("window.showError && window.showError({})", serde_json_string(msg));
        let _ = w.eval(&js);
    }
}

/// Minimal JSON string escaping, so we need no serde_json dependency.
fn serde_json_string(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

fn wait_and_open(app: AppHandle, port: u16) {
    let started = Instant::now();
    loop {
        let exited = {
            let state = app.state::<Server>();
            let mut guard = state.0.lock().unwrap();
            match guard.as_mut().map(|c| c.try_wait()) {
                Some(Ok(Some(status))) => Some(format!("The server stopped ({status}).")),
                Some(Err(e)) => Some(e.to_string()),
                None => Some("The server is not running.".into()),
                _ => None,
            }
        };
        if let Some(msg) = exited {
            let log = app.path().app_log_dir().map(|d| d.join("server.log").display().to_string()).unwrap_or_default();
            show_error(&app, &format!("{msg} Log: {log}"));
            return;
        }
        if healthy(port) {
            if let (Some(w), Ok(url)) = (app.get_webview_window("main"), Url::parse(&format!("http://127.0.0.1:{port}/"))) {
                let _ = w.navigate(url);
            }
            return;
        }
        if started.elapsed() > START_TIMEOUT {
            show_error(&app, "The server did not answer in time.");
            return;
        }
        thread::sleep(Duration::from_millis(250));
    }
}

/// The app and its loading page stay in the window; everything else (obsidian:// links,
/// web links in answers) goes to the system, which opens Obsidian or the browser.
fn keep_in_window(url: &Url, port: u16) -> bool {
    let local = matches!(url.host_str(), Some("127.0.0.1") | Some("localhost")) && url.port() == Some(port);
    if local || matches!(url.scheme(), "tauri" | "about" | "data" | "blob") || url.host_str() == Some("tauri.localhost") {
        return true;
    }
    if matches!(url.scheme(), "http" | "https" | "mailto" | "obsidian") {
        let opener = if cfg!(target_os = "macos") { "open" } else if cfg!(windows) { "explorer" } else { "xdg-open" };
        let _ = Command::new(opener).arg(url.as_str()).spawn();
    }
    false
}

fn stop_server(app: &AppHandle) {
    if let Some(state) = app.try_state::<Server>() {
        if let Some(mut child) = state.0.lock().unwrap().take() {
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let handle = app.handle().clone();
            let port = free_port()?;
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("brainmeter")
                .inner_size(1200.0, 820.0)
                .min_inner_size(720.0, 520.0)
                .on_navigation(move |url| keep_in_window(url, port))
                .build()?;
            match start_server(&handle, port) {
                Ok(child) => {
                    app.manage(Server(Mutex::new(Some(child))));
                    thread::spawn(move || wait_and_open(handle, port));
                }
                Err(e) => {
                    app.manage(Server(Mutex::new(None)));
                    // the loading page may not be ready yet; retry briefly
                    thread::spawn(move || {
                        thread::sleep(Duration::from_millis(800));
                        show_error(&handle, &format!("Could not start the server: {e}"));
                    });
                }
            }
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building brainmeter")
        .run(|app, event| {
            if let RunEvent::Exit = event {
                stop_server(app);
            }
        });
}
