//! 关闭窗口的行为、系统托盘与「后台驻留」。
//!
//! ## 为什么关闭不是一句话的事
//!
//! 本地翻译工具里，关窗口往往有两种意图完全不同的场景：
//!
//! - **真的用完了**：想退出，把内存/显存都还回去
//! - **只是先放一边**：待会儿还要用，不希望每次都得重新冷启动
//!
//! 两者从"点 X"这个动作上分不出来，所以第一次要问一次，并允许
//! 「不再询问」把选择固定下来；之后想改回询问，在设置里能改。
//!
//! 选择固定为「后台」时必须有托盘，否则窗口一藏用户就找不回来了。
//! 托盘创建失败（例如 Linux 缺 appindicator）时退化为最小化——
//! 进程仍在，任务栏也还在，不会把用户关在门外。

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager};

use crate::paths;

/// 关闭行为在 `config.json` 里的键。
const CONFIG_KEY: &str = "closeBehavior";

/// 询问模式下发给前端的确认事件。
const CLOSE_EVENT: &str = "app://close-requested";

/// 托盘是否真的建起来了。没建起来时不能把窗口藏起来。
static TRAY_READY: AtomicBool = AtomicBool::new(false);

/// 点关闭按钮时的行为。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CloseBehavior {
    /// 每次弹确认框
    Ask,
    /// 直接退出
    Quit,
    /// 收进托盘，继续在后台待命
    Tray,
}

impl CloseBehavior {
    /// 读配置。**不认识的写法一律回到「询问」**：
    /// 配置被手改坏时，宁可多问一句，也不能让窗口关不掉或悄悄退出。
    pub fn parse(raw: &str) -> Self {
        match raw {
            "quit" => Self::Quit,
            "tray" => Self::Tray,
            _ => Self::Ask,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Ask => "ask",
            Self::Quit => "quit",
            Self::Tray => "tray",
        }
    }
}

/// 当前配置的关闭行为。
pub fn current(app: &AppHandle) -> CloseBehavior {
    paths::config_value(app, CONFIG_KEY)
        .and_then(|v| v.as_str().map(CloseBehavior::parse))
        .unwrap_or(CloseBehavior::Ask)
}

fn save(app: &AppHandle, behavior: CloseBehavior) -> Result<(), String> {
    paths::set_config_value(app, CONFIG_KEY, serde_json::json!(behavior.as_str()))
}

/// 设置页：修改「关闭窗口时」的行为。
#[tauri::command]
pub fn set_close_behavior(app: AppHandle, behavior: String) -> Result<(), String> {
    let parsed = match behavior.as_str() {
        "ask" => CloseBehavior::Ask,
        "quit" => CloseBehavior::Quit,
        "tray" => CloseBehavior::Tray,
        other => return Err(format!("不支持的关闭行为：{other}")),
    };
    save(&app, parsed)?;
    crate::logging::info("window", format!("关闭行为已改为 {}", parsed.as_str()));
    Ok(())
}

/// 用户在确认框里做出选择。`remember` 为 true 时把这次选择固定下来。
#[tauri::command]
pub fn resolve_close(app: AppHandle, action: String, remember: bool) -> Result<(), String> {
    let behavior = match action.as_str() {
        "quit" => CloseBehavior::Quit,
        "tray" => CloseBehavior::Tray,
        other => return Err(format!("不支持的关闭动作：{other}")),
    };

    if remember {
        save(&app, behavior)?;
        crate::logging::info("window", format!("记住关闭行为 {}", behavior.as_str()));
    }
    apply(&app, behavior);
    Ok(())
}

/// 拦截窗口关闭，按配置决定下一步。
///
/// 注册在 `Builder::on_window_event` 上。**Quit 分支不调用 `prevent_close`**：
/// 让 Tauri 正常关窗并走退出清理（回收推理进程树）。
pub fn on_close_requested(window: &tauri::Window, api: &tauri::CloseRequestApi) {
    let app = window.app_handle();
    match current(app) {
        CloseBehavior::Quit => {
            crate::logging::info("window", "关闭窗口：直接退出");
            // 显式退出，不依赖「关掉最后一个窗口就退出」的平台差异
            // （macOS 上应用默认会留在 Dock 里）。
            app.exit(0);
        }
        CloseBehavior::Tray => {
            api.prevent_close();
            crate::logging::info("window", "关闭窗口：收进托盘");
            hide_to_background(app);
        }
        CloseBehavior::Ask => {
            api.prevent_close();
            crate::logging::info("window", "关闭窗口：询问用户");
            if let Err(e) = app.emit(CLOSE_EVENT, ()) {
                // 前端没接住时不能把窗口卡死：退回直接退出，行为至少可预期
                crate::logging::warn("window", format!("发送关闭询问失败，直接退出: {e}"));
                app.exit(0);
            }
        }
    }
}

fn apply(app: &AppHandle, behavior: CloseBehavior) {
    match behavior {
        CloseBehavior::Quit => {
            crate::logging::info("window", "用户选择退出");
            app.exit(0);
        }
        CloseBehavior::Tray => {
            crate::logging::info("window", "用户选择后台运行");
            hide_to_background(app);
        }
        CloseBehavior::Ask => {}
    }
}

/// 把主窗口收进后台。
///
/// 有托盘就隐藏（真正的"后台驻留"）；没有托盘就最小化——
/// 隐藏而没有托盘等于把用户关在门外。
fn hide_to_background(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };

    if TRAY_READY.load(Ordering::Relaxed) {
        if let Err(e) = window.hide() {
            crate::logging::warn("window", format!("隐藏窗口失败: {e}"));
        }
    } else {
        crate::logging::warn("window", "托盘不可用，改为最小化而不是隐藏");
        let _ = window.minimize();
    }
}

/// 显示并聚焦主窗口（托盘点击 / 菜单 / macOS 点 Dock 图标）。
pub fn show_main_window(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.show();
    let _ = window.unminimize();
    let _ = window.set_focus();
}

/// 创建系统托盘：左键点图标回到窗口，菜单提供「显示 / 退出」。
///
/// 失败不阻断开机——只是「后台运行」会退化成最小化（见 [`hide_to_background`]）。
pub fn init_tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::menu::{MenuBuilder, MenuItemBuilder};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};

    let show = MenuItemBuilder::with_id("show", "显示主窗口").build(app)?;
    let quit = MenuItemBuilder::with_id("quit", "退出 Xieyi").build(app)?;
    let menu = MenuBuilder::new(app).items(&[&show, &quit]).build()?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("Xieyi 写意")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_main_window(app),
            "quit" => {
                crate::logging::info("window", "托盘菜单：退出");
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    TRAY_READY.store(true, Ordering::Relaxed);
    crate::logging::info("window", "系统托盘已就绪");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 配置里的三种合法值都要能认回来。
    #[test]
    fn parses_known_behaviors() {
        assert_eq!(CloseBehavior::parse("ask"), CloseBehavior::Ask);
        assert_eq!(CloseBehavior::parse("quit"), CloseBehavior::Quit);
        assert_eq!(CloseBehavior::parse("tray"), CloseBehavior::Tray);
    }

    /// 配置被手改坏 / 未来新增了未知值：回到「询问」而不是猜，
    /// 否则可能出现"窗口怎么都关不掉"或"点 X 直接退出"。
    #[test]
    fn unknown_values_fall_back_to_ask() {
        assert_eq!(CloseBehavior::parse(""), CloseBehavior::Ask);
        assert_eq!(CloseBehavior::parse("minimize"), CloseBehavior::Ask);
        assert_eq!(CloseBehavior::parse("QUIT"), CloseBehavior::Ask);
    }

    /// 写出去的值必须是界面认识的三个字符串，不能带枚举名。
    #[test]
    fn serializes_to_stable_strings() {
        assert_eq!(CloseBehavior::Ask.as_str(), "ask");
        assert_eq!(CloseBehavior::Quit.as_str(), "quit");
        assert_eq!(CloseBehavior::Tray.as_str(), "tray");
    }
}
