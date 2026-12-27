// App máy tính của CodeLens: cùng giao diện với trang web (thư mục dist đóng gói sẵn), thêm cửa sổ riêng và menu.
// Trang không được gọi lệnh nào của hệ điều hành; menu chỉ gửi một sự kiện sang trang (xem src/desktop.ts).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::menu::{AboutMetadata, Menu, MenuEvent, MenuItem, PredefinedMenuItem, Submenu};
use tauri::webview::{DownloadEvent, NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_dialog::{DialogExt, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::StateFlags;

const MAIN: &str = "main";
const WEBSITE: &str = "https://devk4z.github.io/codelens/";

struct Zoom(Mutex<f64>);

/// Trang của chính app; mọi địa chỉ khác mở bằng trình duyệt của máy.
fn is_app_page(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" => true,
        "http" | "https" => match url.host_str() {
            Some("tauri.localhost") => true,
            Some("localhost") => cfg!(debug_assertions),
            _ => false,
        },
        _ => false,
    }
}

fn open_in_browser(app: &AppHandle, url: &Url) {
    if matches!(url.scheme(), "http" | "https" | "mailto") {
        if let Err(error) = app.opener().open_url(url.as_str(), None::<&str>) {
            eprintln!("Không mở được {url}: {error}");
        }
    }
}

/// Hỏi nơi lưu tệp vừa xuất. Tệp nằm tạm trong thư mục riêng của app: ghi thẳng vào Tải về thì macOS dừng app để hỏi quyền.
fn save_as(app: &AppHandle, temp: PathBuf) {
    let name = temp.file_name().unwrap_or_default().to_string_lossy().into_owned();
    let app = app.clone();
    app.dialog().file().set_title("Lưu tệp").set_file_name(name).save_file({
        let app = app.clone();
        move |target| {
            let saved = match target.and_then(|target| target.into_path().ok()) {
                Some(target) => fs::copy(&temp, target).map(|_| ()),
                None => Ok(()), // người dùng bấm Hủy
            };
            let _ = fs::remove_file(&temp);
            if let Err(error) = saved {
                app.dialog()
                    .message(format!("Không lưu được tệp: {error}. Hãy chọn thư mục khác."))
                    .title("CodeLens")
                    .kind(MessageDialogKind::Error)
                    .show(|_| {});
            }
        }
    });
}

/// Chỗ tạm cho tệp đang xuất, giữ nguyên tên trang đã đặt.
fn temp_file(dir: &Path, suggested: &Path) -> Option<PathBuf> {
    let temp = dir.join(suggested.file_name()?);
    fs::create_dir_all(dir).ok()?;
    let _ = fs::remove_file(&temp); // còn sót nếu lần trước app bị tắt giữa chừng
    Some(temp)
}

fn main_window(app: &AppHandle) -> Option<WebviewWindow> {
    app.get_webview_window(MAIN)
}

fn on_menu(app: &AppHandle, event: MenuEvent) {
    let Some(window) = main_window(app) else { return };
    let id = event.id().as_ref();
    let result = match id {
        "web" => {
            open_in_browser(app, &Url::parse(WEBSITE).expect("địa chỉ web hợp lệ"));
            Ok(())
        }
        "zoom-in" | "zoom-out" | "zoom-reset" => {
            let state = app.state::<Zoom>();
            let mut zoom = state.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
            *zoom = match id {
                "zoom-in" => (*zoom + 0.1).min(2.0),
                "zoom-out" => (*zoom - 0.1).max(0.6),
                _ => 1.0,
            };
            window.set_zoom(*zoom)
        }
        // CodeLens nhận sự kiện thì chặn lại; trang Lộ trình không nhận nên quay về CodeLens kèm lệnh.
        _ => window.eval(format!(
            "window.dispatchEvent(new CustomEvent('codelens:menu',{{detail:'{id}',cancelable:true}}))&&(location.href='/index.html#lenh={id}')"
        )),
    };
    if let Err(error) = result {
        eprintln!("Lệnh {id} không chạy được: {error}");
    }
}

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let item = |id: &str, text: &str, key: Option<&str>| MenuItem::with_id(app, id, text, true, key);
    let line = || PredefinedMenuItem::separator(app);
    let about = PredefinedMenuItem::about(
        app,
        Some("Giới thiệu CodeLens"),
        Some(AboutMetadata {
            name: Some("CodeLens".into()),
            version: Some(app.package_info().version.to_string()),
            comments: Some("Viết C++ và xem chương trình chạy từng dòng".into()),
            website: Some(WEBSITE.into()),
            ..Default::default()
        }),
    )?;
    let quit = PredefinedMenuItem::quit(app, Some("Thoát CodeLens"))?;

    #[cfg(target_os = "macos")]
    let first = Submenu::with_items(
        app,
        "CodeLens",
        true,
        &[
            &about,
            &line()?,
            &PredefinedMenuItem::hide(app, Some("Ẩn CodeLens"))?,
            &PredefinedMenuItem::hide_others(app, Some("Ẩn ứng dụng khác"))?,
            &PredefinedMenuItem::show_all(app, Some("Hiện tất cả"))?,
            &line()?,
            &quit,
        ],
    )?;
    #[cfg(not(target_os = "macos"))]
    let first = Submenu::with_items(app, "Tệp", true, &[&about, &line()?, &quit])?;

    // Trình soạn thảo cần menu này trên macOS thì ⌘C, ⌘V, ⌘Z mới hoạt động.
    let edit = Submenu::with_items(
        app,
        "Sửa",
        true,
        &[
            &PredefinedMenuItem::undo(app, Some("Hoàn tác"))?,
            &PredefinedMenuItem::redo(app, Some("Làm lại"))?,
            &line()?,
            &PredefinedMenuItem::cut(app, Some("Cắt"))?,
            &PredefinedMenuItem::copy(app, Some("Sao chép"))?,
            &PredefinedMenuItem::paste(app, Some("Dán"))?,
            &PredefinedMenuItem::select_all(app, Some("Chọn tất cả"))?,
        ],
    )?;
    let learn = Submenu::with_items(
        app,
        "Học",
        true,
        &[
            // Phím Ctrl/⌘ + Enter do trang xử lý; đặt thêm ở menu thì có máy chạy hai lần.
            &item("run", "Chạy chương trình", None)?,
            &item("check", "Kiểm tra bằng test", None)?,
            &line()?,
            &item("bank", "Ngân hàng bài tập", Some("CmdOrCtrl+B"))?,
            &item("roadmap", "Lộ trình học", Some("CmdOrCtrl+L"))?,
            &item("tutor", "Trợ lý DSA", Some("CmdOrCtrl+J"))?,
            &item("exam", "Làm bài thi", None)?,
        ],
    )?;
    let view = Submenu::with_items(
        app,
        "Xem",
        true,
        &[
            &item("theme", "Đổi nền sáng/tối", None)?,
            &line()?,
            &item("zoom-in", "Phóng to", Some("CmdOrCtrl+="))?,
            &item("zoom-out", "Thu nhỏ", Some("CmdOrCtrl+-"))?,
            &item("zoom-reset", "Cỡ gốc", Some("CmdOrCtrl+0"))?,
            &line()?,
            &PredefinedMenuItem::fullscreen(app, Some("Toàn màn hình"))?,
        ],
    )?;
    let window = Submenu::with_items(
        app,
        "Cửa sổ",
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some("Thu nhỏ cửa sổ"))?,
            &PredefinedMenuItem::close_window(app, Some("Đóng cửa sổ"))?,
        ],
    )?;
    let help = Submenu::with_items(app, "Trợ giúp", true, &[&item("web", "Mở CodeLens trên web", None)?])?;
    Menu::with_items(app, &[&first, &edit, &learn, &view, &window, &help])
}

fn main() {
    tauri::Builder::default()
        // Mở app lần nữa thì đưa cửa sổ đang có lên trước (macOS tự làm việc này).
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = main_window(app) {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        // Trang không được gọi plugin này; liên kết ngoài do on_navigation và on_new_window bên dưới xử lý.
        .plugin(tauri_plugin_opener::Builder::new().open_js_links_on_click(false).build())
        // Không nhớ chế độ toàn màn hình: đóng app giữa bài thi thì lần sau mở lại vẫn là cửa sổ thường.
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(StateFlags::SIZE | StateFlags::POSITION | StateFlags::MAXIMIZED)
                .build(),
        )
        .manage(Zoom(Mutex::new(1.0)))
        .menu(build_menu)
        .on_menu_event(on_menu)
        .setup(|app| {
            let (links, popups) = (app.handle().clone(), app.handle().clone());
            let saving = Mutex::new(None::<PathBuf>);
            WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()))
                .title("CodeLens")
                .inner_size(1320.0, 860.0)
                .min_inner_size(720.0, 520.0)
                .center()
                .visible(false) // hiện khi trang đã vẽ xong để không nháy trắng
                .on_page_load(|window, payload| {
                    if payload.event() == PageLoadEvent::Finished {
                        let _ = window.show();
                    }
                })
                .on_navigation(move |url| {
                    let inside = is_app_page(url);
                    if !inside {
                        open_in_browser(&links, url);
                    }
                    inside
                })
                .on_new_window(move |url, _features| {
                    if !is_app_page(&url) {
                        open_in_browser(&popups, &url);
                    } else if let Some(window) = main_window(&popups) {
                        let _ = window.navigate(url);
                    }
                    NewWindowResponse::Deny
                })
                // "Xuất file" ở trang Lộ trình. Chỉ nhận tệp do chính trang tạo ra.
                .on_download(move |webview, event| {
                    let mut saving = saving.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                    match event {
                        DownloadEvent::Requested { url, destination } => {
                            let dir = webview.path().app_cache_dir().ok().map(|dir| dir.join("xuat"));
                            let temp = dir.filter(|_| url.scheme() == "blob").and_then(|dir| temp_file(&dir, destination));
                            let Some(temp) = temp else { return false };
                            *destination = temp.clone();
                            *saving = Some(temp);
                        }
                        DownloadEvent::Finished { success, .. } => {
                            if let Some(temp) = saving.take().filter(|_| success) {
                                save_as(webview.app_handle(), temp);
                            }
                        }
                        _ => {}
                    }
                    true
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("không mở được CodeLens");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_its_own_pages_stay_inside_the_app() {
        let inside = |url: &str| is_app_page(&Url::parse(url).unwrap());
        assert!(inside("tauri://localhost/index.html#bai=L2-04"));
        assert!(inside("http://tauri.localhost/lo-trinh/index.html"));
        assert!(!inside("https://devk4z.github.io/codelens/"));
        assert!(!inside("https://www.youtube.com/watch?v=x"));
        assert!(!inside("https://tauri.localhost.evil.example/"));
        assert!(!inside("file:///etc/passwd"));
        assert!(!inside("javascript:alert(1)"));
    }

    #[test]
    fn an_exported_file_stays_in_the_app_folder_until_a_place_is_chosen() {
        let dir = std::env::temp_dir().join(format!("codelens-test-{}", std::process::id()));
        let temp = temp_file(&dir, Path::new("/Users/ai/Downloads/lo-trinh-dsa.json")).unwrap();
        assert_eq!(temp, dir.join("lo-trinh-dsa.json"));
        assert!(dir.is_dir());
        assert_eq!(temp_file(&dir, Path::new("/")), None);
        fs::remove_dir_all(dir).unwrap();
    }
}
