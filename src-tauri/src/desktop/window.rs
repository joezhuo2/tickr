//! The main window: create on demand, destroy on minimize (when enabled),
//! and remember position and size across re-creations.

use std::sync::{Arc, Mutex};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::time::{Duration, Instant};

use tauri::utils::config::BackgroundThrottlingPolicy;
use tauri::window::Color;
use tauri::{
    AppHandle, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    Window, WindowEvent,
};

use crate::settings::{Geometry, Theme};
use crate::state::{lock, Shared};

pub const LABEL: &str = "main";

static SHOWN: AtomicBool = AtomicBool::new(false);
static CHARTS: AtomicU32 = AtomicU32::new(1);

/// When the window last lost focus. Clicking the Windows tray icon activates
/// the taskbar first, so the window is no longer focused when the click lands.
static BLURRED_AT: Mutex<Option<Instant>> = Mutex::new(None);
/// A focus loss this recent still counts as focused for a tray click.
const TRAY_GRACE: Duration = Duration::from_millis(500);

/// Software compositing; the GPU process costs ~100 MB for a static chart.
#[cfg(windows)]
pub const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --disable-gpu";

pub fn get(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(LABEL)
}

/// Shows and focuses the window, creating it if needed.
pub fn open(app: &AppHandle) {
    if let Some(w) = get(app) {
        let _ = w.unminimize();
        let _ = w.show();
        sync_page(&w);
        let _ = w.set_focus();
        visibility_changed(&w.state::<Arc<Shared>>(), shown(&w));
        return;
    }
    if let Err(e) = create(app, true) {
        log::error!("main window: {e}");
    }
}

/// Loads the window hidden so background chart alerts can run.
pub fn preload(app: &AppHandle) {
    if get(app).is_some() {
        return;
    }
    if let Err(e) = create(app, false) {
        log::error!("main window: {e}");
    }
}

fn keep_loaded(settings: &crate::settings::Settings) -> bool {
    settings.background_chart_alerts || !settings.unload_on_minimize
}

/// Hotkey action: minimize when focused, otherwise open.
pub fn toggle(app: &AppHandle) {
    match get(app) {
        Some(w) if shown(&w) && w.is_focused().unwrap_or(false) => dismiss(&w),
        _ => open(app),
    }
}

/// Tray left-click: like the hotkey, but a window that lost focus to the
/// click itself still counts as focused.
pub fn tray_toggle(app: &AppHandle) {
    match get(app) {
        Some(w) if shown(&w) && (w.is_focused().unwrap_or(false) || recently_blurred()) => dismiss(&w),
        _ => open(app),
    }
}

pub fn shown(w: &WebviewWindow) -> bool {
    !w.is_minimized().unwrap_or(false) && w.is_visible().unwrap_or(false)
}

fn recently_blurred() -> bool {
    lock(&BLURRED_AT).is_some_and(|t| t.elapsed() < TRAY_GRACE)
}

#[cfg(not(target_os = "macos"))]
fn dismiss(w: &WebviewWindow) {
    let _ = w.minimize();
}

/// With no Dock icon (accessory policy) a minimized window has nowhere
/// obvious to come back from, so the hotkey hides or unloads it instead.
#[cfg(target_os = "macos")]
fn dismiss(w: &WebviewWindow) {
    let shared = w.state::<Arc<Shared>>().inner().clone();
    if !keep_loaded(&lock(&shared.settings)) {
        // Moved and Resized events keep the geometry current.
        persist_geometry(&shared);
        let _ = w.destroy();
    } else {
        let _ = w.hide();
        visibility_changed(&shared, false);
    }
}

fn build(app: &AppHandle, label: &str, title: &str, script: &str) -> tauri::Result<WebviewWindow> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let settings = lock(&shared.settings).clone();
    let on_top = settings.always_on_top;
    // The page reads this before its first frame instead of invoking get_init.
    let init = serde_json::to_string(&crate::commands::init::init_payload(&shared)).unwrap_or_else(|_| "null".into());
    // Match the page background so the window never flashes white.
    let bg = background(settings.theme);

    let builder = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()));
    #[cfg(windows)]
    let builder = builder.additional_browser_args(BROWSER_ARGS);
    // shortcut: applies from the next window creation (restart), re-create the window on toggle if macOS users report stalls
    let builder = if label == LABEL && settings.background_chart_alerts {
        builder.background_throttling(BackgroundThrottlingPolicy::Disabled)
    } else {
        builder
    };
    let win = builder
        .title(title)
        .inner_size(1100.0, 680.0)
        .min_inner_size(640.0, 360.0)
        .always_on_top(on_top)
        .background_color(bg)
        .initialization_script(format!("window.__TICKR_INIT__ = {init};{script}"))
        .visible(false)
        .build()?;

    win.set_zoom(f64::from(settings.text_size) / 100.0)?;
    Ok(win)
}

pub fn open_chart(app: &AppHandle, view: &crate::desktop::chartwin::ChartWindow) -> tauri::Result<WebviewWindow> {
    let label = format!("{}{}", crate::desktop::chartwin::PREFIX, CHARTS.fetch_add(1, Ordering::Relaxed));
    build(app, &label, &format!("tickr · {}", view.symbol), &crate::desktop::chartwin::script(view))
}

pub fn place(win: &WebviewWindow, g: &Geometry) -> tauri::Result<()> {
    for _ in 0..2 {
        win.set_position(PhysicalPosition::new(g.x, g.y))?;
        win.set_size(PhysicalSize::new(g.w, g.h))?;
    }
    Ok(())
}

fn create(app: &AppHandle, show: bool) -> tauri::Result<()> {
    let shared = app.state::<Arc<Shared>>().inner().clone();
    let geometry = *lock(&shared.geometry);
    let win = build(app, LABEL, "tickr", "")?;
    match geometry.filter(|g| on_screen(&win, g)) {
        Some(g) => place(&win, &g)?,
        None => win.center()?,
    }
    if show {
        win.show()?;
        visibility_changed(&shared, shown(&win));
        win.set_focus()?;
    }
    sync_page(&win);
    Ok(())
}

pub fn is_dark(theme: Theme) -> bool {
    match theme {
        Theme::System => os_dark(),
        Theme::Light => false,
        Theme::Dark => true,
    }
}

pub fn background(theme: Theme) -> Color {
    if is_dark(theme) { Color(17, 17, 19, 255) } else { Color(255, 255, 255, 255) }
}

/// Whether the OS is in dark mode (Windows apps theme setting).
#[cfg(windows)]
fn os_dark() -> bool {
    use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
    let wide = |s: &str| s.encode_utf16().chain(Some(0)).collect::<Vec<u16>>();
    let key = wide(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize");
    let value = wide("AppsUseLightTheme");
    let mut data: u32 = 1;
    let mut size = std::mem::size_of::<u32>() as u32;
    // SAFETY: valid NUL-terminated strings and a correctly sized out buffer.
    let rc = unsafe {
        RegGetValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            value.as_ptr(),
            RRF_RT_REG_DWORD,
            std::ptr::null_mut(),
            (&mut data as *mut u32).cast(),
            &mut size,
        )
    };
    rc == 0 && data == 0
}

/// Whether macOS is in dark mode. The global AppleInterfaceStyle default is
/// "Dark" in dark mode (including "Auto" after sunset) and unset in light.
#[cfg(target_os = "macos")]
fn os_dark() -> bool {
    std::process::Command::new("defaults")
        .args(["read", "-g", "AppleInterfaceStyle"])
        .output()
        .map(|o| o.status.success() && String::from_utf8_lossy(&o.stdout).trim() == "Dark")
        .unwrap_or(false)
}

#[cfg(not(any(windows, target_os = "macos")))]
fn os_dark() -> bool {
    false
}

fn reachable(g: &Geometry, x: i32, y: i32, w: u32, h: u32) -> bool {
    g.x >= x - 50 && g.y >= y - 50 && g.x < x + w as i32 - 100 && g.y < y + h as i32 - 60
}

pub fn on_screen(win: &WebviewWindow, g: &Geometry) -> bool {
    win.available_monitors().unwrap_or_default().iter().any(|m| {
        let (p, s) = (m.position(), m.size());
        reachable(g, p.x, p.y, s.width, s.height)
    })
}

fn record_geometry(win: &Window, shared: &Shared) {
    if win.is_minimized().unwrap_or(false) {
        return;
    }
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.inner_size()) else { return };
    // Windows reports -32000 for minimized windows.
    if pos.x <= -30000 || size.width == 0 {
        return;
    }
    *lock(&shared.geometry) = Some(Geometry { x: pos.x, y: pos.y, w: size.width, h: size.height });
}

pub fn persist_geometry(shared: &Shared) {
    let g = *lock(&shared.geometry);
    if g.is_some() {
        shared.update_settings(|s| s.geometry = g);
    }
}

pub fn persist_all(shared: &Shared) {
    persist_geometry(shared);
    crate::desktop::ticker::persist_geometry(shared);
    crate::desktop::chartwin::persist(shared);
}

fn visibility_changed(shared: &Shared, visible: bool) {
    if !SHOWN.swap(visible, Ordering::Relaxed) && visible {
        shared.wake.notify_one();
    }
}

#[cfg(windows)]
fn sync_page(w: &WebviewWindow) {
    static HIDDEN: Mutex<Vec<String>> = Mutex::new(Vec::new());
    let hide = if w.label() == LABEL { !shown(w) } else { w.is_minimized().unwrap_or(false) };
    let mut hidden = lock(&HIDDEN);
    if hide == hidden.iter().any(|l| l == w.label()) {
        return;
    }
    if hide {
        hidden.push(w.label().to_string());
    } else {
        hidden.retain(|l| l != w.label());
    }
    drop(hidden);
    for page in [Some(w.clone()), crate::desktop::web::find(w.app_handle(), w.label())].into_iter().flatten() {
        let page: &tauri::Webview = page.as_ref();
        if let Err(e) = if hide { page.hide() } else { page.show() } {
            log::warn!("page visibility: {e}");
        }
    }
}

#[cfg(not(windows))]
fn sync_page(_w: &WebviewWindow) {}

pub fn on_event(win: &Window, ev: &WindowEvent) {
    if win.label().starts_with(crate::desktop::web::PREFIX) {
        return;
    }
    if matches!(ev, WindowEvent::Destroyed) {
        crate::desktop::web::close(win.app_handle(), win.label());
    } else if let Some(w) = win.app_handle().get_webview_window(win.label()) {
        sync_page(&w);
    }
    if win.label() == crate::desktop::ticker::LABEL {
        crate::desktop::ticker::on_event(win, ev);
        return;
    }
    if win.label() == crate::desktop::quickquote::LABEL {
        crate::desktop::quickquote::on_event(win, ev);
        return;
    }
    if win.label() != LABEL {
        crate::desktop::chartwin::on_event(win, ev);
        if matches!(ev, WindowEvent::Destroyed) {
            win.state::<Arc<Shared>>().live.unwatch(win.label());
        }
        return;
    }
    let shared = win.state::<Arc<Shared>>().inner().clone();
    if matches!(ev, WindowEvent::Destroyed) { shared.live.unwatch(win.label()); }
    let visible = !matches!(ev, WindowEvent::Destroyed)
        && !win.is_minimized().unwrap_or(false) && win.is_visible().unwrap_or(false);
    visibility_changed(&shared, visible);
    match ev {
        WindowEvent::Moved(_) => record_geometry(win, &shared),
        WindowEvent::Focused(false) => *lock(&BLURRED_AT) = Some(Instant::now()),
        WindowEvent::Resized(_) => {
            if win.is_minimized().unwrap_or(false) {
                if !keep_loaded(&lock(&shared.settings)) {
                    persist_geometry(&shared);
                    let w = win.clone();
                    // Destroy outside the event callback.
                    tauri::async_runtime::spawn(async move {
                        let _ = w.destroy();
                    });
                }
            } else {
                record_geometry(win, &shared);
            }
        }
        WindowEvent::CloseRequested { api, .. } => {
            persist_geometry(&shared);
            if lock(&shared.settings).background_chart_alerts {
                api.prevent_close();
                let _ = win.hide();
                visibility_changed(&shared, false);
                if let Some(w) = get(win.app_handle()) {
                    sync_page(&w);
                }
            }
        }
        WindowEvent::Destroyed => persist_geometry(&shared),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_left_at_a_screen_edge_is_not_restored_out_of_reach() {
        let at = |x, y| reachable(&Geometry { x, y, w: 1100, h: 680 }, 0, 0, 1920, 1080);
        assert!(at(0, 0) && at(-8, -8) && at(1700, 900));
        assert!(!at(1915, 100) && !at(100, 1075) && !at(2500, 100) && !at(-900, 100));
    }
}
