import type { ReactNode } from "react";

export type ToastTone = "info" | "success" | "error";

const TONE_COLOR: Record<ToastTone, string> = {
  info: "var(--text-muted)",
  success: "var(--brand-text)",
  error: "var(--danger)",
};

const TONE_DOT: Record<ToastTone, string> = {
  info: "var(--text-muted)",
  success: "var(--brand)",
  error: "var(--danger)",
};

interface Props {
  /** `null` 表示不显示 */
  message: string | null;
  tone?: ToastTone;
  /** 可选的操作按钮，例如"查看" */
  action?: ReactNode;
  onClose?: () => void;
}

/**
 * 全局瞬时提示：固定在窗口底部居中，不参与页面布局。
 *
 * 只负责展示；出现/消失的定时由调用方管理（各页面已有各自的
 * `setTimeout` 逻辑，先统一外观，再逐步收敛状态）。
 */
export function Toast({ message, tone = "info", action, onClose }: Props) {
  if (!message) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[80] flex justify-center px-4">
      <div
        className="toast-pop pointer-events-auto flex max-w-[520px] items-center gap-2 rounded-lg border px-3 py-2 text-[12px]"
        style={{
          background: "var(--surface)",
          borderColor:
            tone === "error"
              ? "color-mix(in srgb, var(--danger) 42%, var(--border))"
              : "var(--border-strong)",
          color: TONE_COLOR[tone],
          boxShadow: "var(--shadow-2)",
        }}
        role={tone === "error" ? "alert" : "status"}
        aria-live={tone === "error" ? "assertive" : "polite"}
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ background: TONE_DOT[tone] }}
          aria-hidden
        />
        <span className="min-w-0 flex-1 break-words">{message}</span>
        {action}
        {onClose && (
          <button
            type="button"
            className="btn -mr-1 shrink-0 rounded px-1 text-[14px] leading-none opacity-60"
            style={{ background: "transparent", color: "inherit" }}
            onClick={onClose}
            aria-label="关闭提示"
            title="关闭"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path
                d="m6 6 12 12M18 6 6 18"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>
    </div>
  );
}
