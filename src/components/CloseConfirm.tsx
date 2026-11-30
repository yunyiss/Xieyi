import { useEffect, useRef, useState } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { onCloseRequested, resolveClose } from "../lib/ipc";
import { useFocusTrap } from "../lib/useFocusTrap";
import { Switch } from "./Switch";

/**
 * 关闭窗口的确认框。
 *
 * ## 为什么由前端画，而不是系统消息框
 *
 * 系统消息框没有「不再询问」这种勾选项（Tauri 的 dialog 插件只有
 * 按钮），而"每次关窗都问一遍"是很烦的。自己画一个，才能同时给出
 * 三个选择：取消、退出、后台，并把"记住这次选择"放进去。
 *
 * ## 失败要留在框里
 *
 * `resolve_close` 失败时窗口既没退出也没隐藏，用户看到框消失会以为
 * 关成功了。错误必须显示在这个框内，并且框不能关。
 */
export function CloseConfirm() {
  const [open, setOpen] = useState(false);
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let un: UnlistenFn | null = null;
    let dead = false;

    onCloseRequested(() => {
      setOpen(true);
      // 每次都从"不记住"开始：上一次勾过的意图不该被浏览器式地延续
      setRemember(false);
      setError("");
    })
      .then((fn) => {
        if (dead) fn();
        else un = fn;
      })
      .catch(() => {
        // 非 Tauri 环境（组件测试 / 浏览器预览）没有事件通道，忽略
      });

    return () => {
      dead = true;
      un?.();
    };
  }, []);

  // Esc 取消：等于"我点错了，先别关"
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

  // 弹窗打开后焦点进入框内，默认落在「取消」上，避免回车误退出
  useFocusTrap(dialogRef, open);

  if (!open) return null;

  const choose = async (action: "tray" | "quit") => {
    setBusy(true);
    setError("");
    try {
      await resolveClose(action, remember);
      // 成功时窗口已隐藏或进程已退出；这行通常来不及被看到
      setOpen(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const secondary = {
    background: "var(--surface)",
    borderColor: "var(--border)",
    color: "var(--text)",
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center px-4"
      style={{
        background: "color-mix(in srgb, var(--text) 22%, transparent)",
        backdropFilter: "blur(2px)",
      }}
      onClick={() => {
        if (!busy) setOpen(false);
      }}
    >
      <div
        ref={dialogRef}
        className="card w-[420px] max-w-full p-5"
        role="dialog"
        aria-modal="true"
        aria-labelledby="close-confirm-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2
          id="close-confirm-title"
          className="m-0 text-[15px] font-medium"
          style={{ color: "var(--text)" }}
        >
          要退出 Xieyi 写意吗？
        </h2>
        <p
          className="m-0 mt-2 text-[12px] leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          可以让它留在后台继续待命：窗口收进系统托盘，随时从托盘回来；
          也可以直接退出，把内存和显存都释放掉。
        </p>

        <div className="mt-3 flex items-center gap-2">
          <Switch
            checked={remember}
            onChange={setRemember}
            label="不再询问"
            disabled={busy}
          />
          <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>
            不再询问（之后可在设置里修改）
          </span>
        </div>

        {error && (
          <p className="m-0 mt-2 text-[11px]" style={{ color: "var(--danger)" }}>
            {error}
          </p>
        )}

        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            data-autofocus
            className="btn h-8 rounded-lg border px-3 text-[12px]"
            style={secondary}
            disabled={busy}
            onClick={() => setOpen(false)}
          >
            取消
          </button>
          <button
            className="btn h-8 rounded-lg border px-3 text-[12px]"
            style={secondary}
            disabled={busy}
            onClick={() => void choose("quit")}
          >
            退出程序
          </button>
          <button
            className="btn h-8 rounded-lg border px-3 text-[12px]"
            style={{
              background: "var(--accent-btn)",
              color: "var(--accent-btn-text)",
              border: "none",
            }}
            disabled={busy}
            onClick={() => void choose("tray")}
          >
            后台运行
          </button>
        </div>
      </div>
    </div>
  );
}
