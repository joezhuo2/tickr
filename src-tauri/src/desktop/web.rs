use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::ipc::Invoke;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Runtime, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tokio::sync::Mutex;

use crate::state::{lock, Shared};

pub const PREFIX: &str = "web-";

static OPENING: Mutex<()> = Mutex::const_new(());

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Rect {
    x: f64,
    y: f64,
    w: f64,
    h: f64,
}

#[derive(Debug, Clone, Default, Serialize)]
struct Page {
    title: Option<String>,
    loading: Option<bool>,
}

pub fn guard<R: Runtime>(handler: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        if invoke.message.webview_ref().label().starts_with(PREFIX) {
            invoke.resolver.reject("not allowed");
            return true;
        }
        handler(invoke)
    }
}

fn label(host: &str) -> String {
    format!("{PREFIX}{host}")
}

pub fn find(app: &AppHandle, host: &str) -> Option<WebviewWindow> {
    app.get_webview_window(&label(host))
}

fn page_url(url: &str) -> Result<Url, String> {
    let url = Url::parse(url).map_err(|e| e.to_string())?;
    if matches!(url.scheme(), "http" | "https") && navigable(&url) { Ok(url) } else { Err("not a web link".into()) }
}

fn navigable(url: &Url) -> bool {
    match url.scheme() {
        "http" | "https" => url.host_str().is_some_and(|h| h != "localhost" && !h.ends_with(".localhost")),
        "about" | "blob" | "data" => true,
        _ => false,
    }
}

fn to_physical(r: Rect, k: f64) -> (PhysicalPosition<i32>, PhysicalSize<u32>) {
    let px = |v: f64| (v * k).round();
    (PhysicalPosition::new(px(r.x) as i32, px(r.y) as i32), PhysicalSize::new(px(r.w).max(1.0) as u32, px(r.h).max(1.0) as u32))
}

fn place(host: &WebviewWindow, page: &WebviewWindow, rect: Rect, zoom: f64) -> tauri::Result<()> {
    let (pos, size) = to_physical(rect, host.scale_factor()? * zoom);
    #[cfg(not(windows))]
    let pos = {
        let origin = host.inner_position()?;
        PhysicalPosition::new(pos.x + origin.x, pos.y + origin.y)
    };
    page.set_size(size)?;
    page.set_position(pos)
}

#[cfg(windows)]
fn raise(page: &WebviewWindow) -> tauri::Result<()> {
    use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOP, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE};
    let hwnd = page.hwnd()?.0;
    // SAFETY: the handle belongs to a live window; only its z-order changes.
    unsafe { SetWindowPos(hwnd.cast(), HWND_TOP, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE) };
    Ok(())
}

#[cfg(not(windows))]
fn raise(_page: &WebviewWindow) -> tauri::Result<()> {
    Ok(())
}

fn zoom(shared: &Shared) -> f64 {
    f64::from(lock(&shared.settings).text_size) / 100.0
}

fn create(host: &WebviewWindow, shared: &Shared, url: Url) -> tauri::Result<WebviewWindow> {
    let app = host.app_handle().clone();
    let theme = lock(&shared.settings).theme;
    let (on_title, on_load) = (host.label().to_string(), host.label().to_string());
    let (popup_app, popup_host) = (app.clone(), host.label().to_string());
    let builder = WebviewWindowBuilder::new(&app, label(host.label()), WebviewUrl::External(url))
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .skip_taskbar(true)
        .focused(false)
        .visible(false)
        .background_color(crate::desktop::window::background(theme))
        .data_directory(app.path().app_local_data_dir()?.join("web"))
        .on_navigation(navigable)
        .on_new_window(move |url, _| {
            if navigable(&url) {
                let (app, host) = (popup_app.clone(), popup_host.clone());
                tauri::async_runtime::spawn(async move {
                    if let Some(page) = find(&app, &host) {
                        let _ = page.navigate(url);
                    }
                });
            }
            NewWindowResponse::Deny
        })
        .on_document_title_changed(move |page, title| {
            let _ = page.app_handle().emit_to(on_title.as_str(), "web-page", Page { title: Some(title), loading: None });
        })
        .on_page_load(move |page, payload| {
            let loading = matches!(payload.event(), PageLoadEvent::Started);
            let _ = page.app_handle().emit_to(on_load.as_str(), "web-page", Page { title: None, loading: Some(loading) });
        });
    #[cfg(windows)]
    let builder = builder.parent_raw(host.hwnd()?);
    #[cfg(not(windows))]
    let builder = builder.parent(host)?;
    builder.build()
}

#[tauri::command]
pub async fn web_open(window: WebviewWindow, shared: State<'_, Arc<Shared>>, url: String) -> Result<(), String> {
    let url = page_url(&url)?;
    let _opening = OPENING.lock().await;
    match find(window.app_handle(), window.label()) {
        Some(page) => page.navigate(url),
        None => create(&window, &shared, url).map(|_| ()),
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn web_place(window: WebviewWindow, shared: State<'_, Arc<Shared>>, rect: Option<Rect>) -> Result<(), String> {
    let Some(page) = find(window.app_handle(), window.label()) else { return Ok(()) };
    match rect {
        Some(r) => place(&window, &page, r, zoom(&shared)).and_then(|()| page.show()).and_then(|()| raise(&page)),
        None => page.hide(),
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn web_act(window: WebviewWindow, action: String) -> Result<(), String> {
    let Some(page) = find(window.app_handle(), window.label()) else { return Ok(()) };
    match action.as_str() {
        "back" => page.eval("history.back()"),
        "forward" => page.eval("history.forward()"),
        "reload" => page.reload(),
        "browser" => page.url().map(|url| {
            if crate::market::news::is_web_url(url.as_str()) {
                crate::desktop::tray::open_url(url.as_str());
            }
        }),
        _ => return Err("unknown action".into()),
    }
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn web_close(window: WebviewWindow) -> Result<(), String> {
    let _opening = OPENING.lock().await;
    close(window.app_handle(), window.label());
    Ok(())
}

pub fn close(app: &AppHandle, host: &str) {
    if let Some(page) = find(app, host) {
        let _ = page.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn opens_only_public_web_pages() {
        assert!(page_url("https://www.tradingview.com/chart/?symbol=BRK.B").is_ok());
        assert!(page_url("http://example.com").is_ok());
        for bad in ["file:///C:/Windows", "javascript:alert(1)", "about:blank", "http://tauri.localhost/", "https://ipc.localhost/x", "http://localhost:1430/", "nope"] {
            assert!(page_url(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn pages_cannot_navigate_into_the_app() {
        let ok = |u: &str| navigable(&Url::parse(u).unwrap());
        assert!(ok("about:blank"));
        assert!(!ok("http://tauri.localhost/index.html"));
        assert!(!ok("tauri://localhost/"));
        assert!(!ok("ms-settings:privacy"));
    }

    #[test]
    fn scales_css_pixels() {
        let (p, s) = to_physical(Rect { x: 10.0, y: 20.0, w: 300.0, h: 0.0 }, 1.5);
        assert_eq!((p.x, p.y, s.width, s.height), (15, 30, 450, 1));
    }
}
