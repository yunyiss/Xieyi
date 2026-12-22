use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tauri::AppHandle;

use crate::paths;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionMessage {
    /// 消息唯一 id。旧会话文件没有这个字段，读入时前端会补。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub id: Option<String>,
    pub role: String,
    pub content: String,
    /// 思考型模型的思维链。只在对话页展示用，永远不参与请求上下文。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
    /// ready / pending / error / stopped。后端只做透明存储，语义由前端决定。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub status: Option<String>,
    /// 同一条回复的多个版本（重新生成时追加）。没重新生成过的消息没有这个字段。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub versions: Option<Vec<MessageVersion>>,
    /// 当前显示第几版。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub active: Option<u32>,
}

/// 一条回复的一个版本。后端不解释内容，只负责原样存取。
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MessageVersion {
    pub content: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reasoning: Option<String>,
}

/// 一次请求的用量快照，跟着会话一起落盘。
///
/// ## 为什么必须存进会话文件，而不是只放在前端内存
///
/// 上下文用量是"这个会话"的属性。只放内存的话，切走再切回、或者重启
/// 应用后就只剩一个按字数估的粗值——用户看不出这个会话到底用了多少。
/// 存进会话文件后，`list_sessions` 读上来就能恢复真实用量。
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SessionUsage {
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub cached_tokens: u64,
    pub ctx_size: u64,
    pub elapsed_ms: u64,
    /// 本会话累计输入 token
    pub totals_prompt: u64,
    /// 本会话累计输出 token
    pub totals_generated: u64,
}

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct Session {
    pub id: String,
    pub title: String,
    pub model: String,
    pub updated_at: u64,
    pub messages: Vec<SessionMessage>,
    /// 最近一次请求的用量。老会话文件没有这个字段，读入为 `None`。
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub usage: Option<SessionUsage>,
}

fn sessions_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = paths::app_data(app)?.join("sessions");
    paths::ensure(&dir)?;
    Ok(dir)
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// 列出所有会话，按更新时间倒序。
#[tauri::command]
pub fn list_sessions(app: AppHandle) -> Vec<Session> {
    let Ok(dir) = sessions_dir(&app) else {
        return Vec::new();
    };
    let Ok(entries) = std::fs::read_dir(&dir) else {
        return Vec::new();
    };

    let mut out: Vec<Session> = entries
        .flatten()
        .filter(|e| e.path().extension().and_then(|x| x.to_str()) == Some("json"))
        .filter_map(|e| std::fs::read_to_string(e.path()).ok())
        .filter_map(|raw| serde_json::from_str::<Session>(&raw).ok())
        .collect();

    // 按更新时间倒序：最近用过的会话排最前
    out.sort_by_key(|s| std::cmp::Reverse(s.updated_at));
    out
}

#[tauri::command]
pub fn save_session(app: AppHandle, mut session: Session) -> Result<(), String> {
    if session.id.trim().is_empty() {
        return Err("会话 id 为空".into());
    }
    session.updated_at = now_secs();

    let path = sessions_dir(&app)?.join(format!("{}.json", session.id));
    let json = serde_json::to_string_pretty(&session).map_err(|e| e.to_string())?;
    std::fs::write(path, json).map_err(|e| format!("保存会话失败: {e}"))
}

/// 只改标题，**不动 `updated_at`**——改名不该把会话顶到历史最前面。
#[tauri::command]
pub fn rename_session(app: AppHandle, id: String, title: String) -> Result<(), String> {
    if id.is_empty() || id.contains(['/', '\\', '.']) {
        return Err("会话 id 不合法".into());
    }
    let title = title.trim();
    if title.is_empty() {
        return Err("标题不能为空".into());
    }
    if title.chars().count() > 80 {
        return Err("标题太长（最多 80 字）".into());
    }

    let path = sessions_dir(&app)?.join(format!("{id}.json"));
    let raw = std::fs::read_to_string(&path).map_err(|e| format!("读取会话失败: {e}"))?;
    let mut session: Session =
        serde_json::from_str(&raw).map_err(|e| format!("解析会话失败: {e}"))?;
    session.title = title.to_string();

    let json = serde_json::to_string_pretty(&session).map_err(|e| e.to_string())?;
    std::fs::write(&path, json).map_err(|e| format!("保存会话失败: {e}"))
}

#[tauri::command]
pub fn delete_session(app: AppHandle, id: String) -> Result<(), String> {
    // 只允许用 id 拼文件名，防住 ../ 之类的越界
    if id.is_empty() || id.contains(['/', '\\', '.']) {
        return Err("会话 id 不合法".into());
    }

    let path = sessions_dir(&app)?.join(format!("{id}.json"));
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| format!("删除会话失败: {e}"))?;
    }
    Ok(())
}

/// 删除全部会话，返回实际删掉的数量。
///
/// 上下文只存在本地，用户要能一键清干净，不该出现"删不掉的历史"。
#[tauri::command]
pub fn delete_all_sessions(app: AppHandle) -> Result<usize, String> {
    let dir = sessions_dir(&app)?;
    let entries = std::fs::read_dir(&dir).map_err(|e| format!("读取会话目录失败: {e}"))?;

    let mut removed = 0usize;
    for entry in entries.flatten() {
        let path = entry.path();
        if path.extension().and_then(|x| x.to_str()) != Some("json") {
            continue;
        }
        if std::fs::remove_file(&path).is_ok() {
            removed += 1;
        }
    }
    Ok(removed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn old_session_without_reasoning_still_loads() {
        // 加字段之前写下的会话文件必须还能读：这是兼容性的底线
        let raw = r#"{
            "id": "abc",
            "title": "旧对话",
            "model": "m.gguf",
            "updatedAt": 1,
            "messages": [{ "role": "user", "content": "hi" }]
        }"#;
        let session: Session = serde_json::from_str(raw).expect("旧格式应能解析");
        assert_eq!(session.messages.len(), 1);
        assert_eq!(session.messages[0].reasoning, None);
        // 老消息既没有 id 也没有 status，前端读入时会补
        assert_eq!(session.messages[0].id, None);
        assert_eq!(session.messages[0].status, None);
    }

    #[test]
    fn reasoning_round_trips_and_is_omitted_when_empty() {
        let session = Session {
            id: "abc".into(),
            title: "带思考".into(),
            model: "m.gguf".into(),
            updated_at: 1,
            messages: vec![
                SessionMessage {
                    id: Some("m1".into()),
                    role: "user".into(),
                    content: "问".into(),
                    reasoning: None,
                    status: Some("ready".into()),
                    versions: None,
                    active: None,
                },
                SessionMessage {
                    id: Some("m2".into()),
                    role: "assistant".into(),
                    content: "答".into(),
                    reasoning: Some("想了一下".into()),
                    status: Some("stopped".into()),
                    versions: None,
                    active: None,
                },
            ],
            usage: None,
        };

        let json = serde_json::to_string(&session).unwrap();
        assert!(json.contains("\"reasoning\":\"想了一下\""));
        assert!(json.contains("\"id\":\"m1\""));
        assert!(json.contains("\"status\":\"stopped\""));

        let back: Session = serde_json::from_str(&json).unwrap();
        assert_eq!(back.messages[1].reasoning.as_deref(), Some("想了一下"));
        assert_eq!(back.messages[0].reasoning, None);
        assert_eq!(back.messages[0].id.as_deref(), Some("m1"));
        assert_eq!(back.messages[1].status.as_deref(), Some("stopped"));
        // 没有思维链的消息不该写出这个字段，避免会话文件臃肿
        assert!(!json.contains("\"reasoning\":null"));
    }

    /// 多个版本要能原样存取；旧会话（没有这个字段）也要能读。
    #[test]
    fn versions_round_trip_and_old_sessions_still_load() {
        let session = Session {
            id: "abc".into(),
            title: "有分支".into(),
            model: "m.gguf".into(),
            updated_at: 1,
            messages: vec![SessionMessage {
                id: Some("m1".into()),
                role: "assistant".into(),
                content: "第二版".into(),
                reasoning: Some("想二".into()),
                status: Some("ready".into()),
                versions: Some(vec![
                    MessageVersion {
                        content: "第一版".into(),
                        reasoning: None,
                    },
                    MessageVersion {
                        content: "第二版".into(),
                        reasoning: Some("想二".into()),
                    },
                ]),
                active: Some(1),
            }],
            usage: None,
        };

        let json = serde_json::to_string(&session).unwrap();
        assert!(json.contains("\"versions\""));
        assert!(json.contains("\"active\":1"));

        let back: Session = serde_json::from_str(&json).unwrap();
        let versions = back.messages[0].versions.as_ref().unwrap();
        assert_eq!(versions.len(), 2);
        assert_eq!(versions[0].content, "第一版");
        assert_eq!(versions[1].reasoning.as_deref(), Some("想二"));

        // 旧会话没有 versions / active，读入为 None（前端按单版处理）
        let old: Session = serde_json::from_str(
            r#"{
                "id": "x", "title": "旧", "model": "m", "updatedAt": 1,
                "messages": [{ "role": "assistant", "content": "只有一版" }]
            }"#,
        )
        .expect("旧格式应能解析");
        assert_eq!(old.messages[0].versions, None);
        assert_eq!(old.messages[0].active, None);

        // 没有版本的消息不该写出这两个字段
        let plain = serde_json::to_string(&old).unwrap();
        assert!(!plain.contains("\"versions\":null"));
        assert!(!plain.contains("\"active\":null"));
    }

    /// 用量要跟着会话落盘：切走再切回、重启应用后还能看到真实值。
    ///
    /// 旧会话文件没有 `usage` 字段，必须照样能读——否则升级后历史全丢。
    #[test]
    fn usage_round_trips_and_old_sessions_still_load() {
        let session = Session {
            id: "abc".into(),
            title: "有用量".into(),
            model: "m.gguf".into(),
            updated_at: 1,
            messages: vec![],
            usage: Some(SessionUsage {
                prompt_tokens: 1024,
                completion_tokens: 102,
                cached_tokens: 900,
                ctx_size: 4096,
                elapsed_ms: 1500,
                totals_prompt: 2048,
                totals_generated: 300,
            }),
        };

        let json = serde_json::to_string(&session).unwrap();
        assert!(json.contains("\"usage\""));
        assert!(json.contains("\"promptTokens\":1024"));

        let back: Session = serde_json::from_str(&json).unwrap();
        let usage = back.usage.expect("用量应能读回");
        assert_eq!(usage.prompt_tokens, 1024);
        assert_eq!(usage.totals_generated, 300);

        // 老会话没有 usage：读入 None，不报错
        let old: Session = serde_json::from_str(
            r#"{
                "id": "x", "title": "旧", "model": "m", "updatedAt": 1,
                "messages": [{ "role": "user", "content": "hi" }]
            }"#,
        )
        .expect("旧格式应能解析");
        assert!(old.usage.is_none());
        // 没有用量时不该写出空字段
        assert!(
            !serde_json::to_string(&old)
                .unwrap()
                .contains("\"usage\":null")
        );
    }
}
