import type { CSSProperties, ReactNode } from "react";

export type AlertTone = "error" | "warning" | "info" | "success";

const TONE: Record<AlertTone, CSSProperties> = {
  error: {
    background: "var(--surface)",
    borderColor: "color-mix(in srgb, var(--danger) 38%, var(--border))",
    color: "var(--danger)",
  },
  warning: {
    background: "var(--warning-soft)",
    borderColor: "var(--warning-border)",
    color: "var(--warning)",
  },
  info: {
    background: "var(--surface-muted)",
    borderColor: "var(--border)",
    color: "var(--text-muted)",
  },
  success: {
    background: "var(--brand-soft)",
    borderColor: "color-mix(in srgb, var(--brand) 35%, var(--border))",
    color: "var(--brand-text)",
  },
};

function ToneIcon({ tone }: { tone: AlertTone }) {
  if (tone === "success") {
    return (
      <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="m8 12.5 2.5 2.5L16 9.5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (tone === "info") {
    return (
      <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
        <path d="M12 10.5v5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="12" cy="7.8" r="1" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 7.5v6M12 16.5v.01"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
      />
    </svg>
  );
}

interface Props {
  tone?: AlertTone;
  /** 标题；不传则只有正文 */
  title?: string;
  onClose?: () => void;
  className?: string;
  children: ReactNode;
}

/**
 * 统一提示条。
 *
 * 替代此前的六种错误呈现（内联红字、绝对定位浮条、面板浮条、
 * 底部居中、卡片红块、卡片红字）。调用方决定放在哪里，组件只负责
 * 语义与外观；`error` 自动带 `role="alert"`。
 */
export function Alert({
  tone = "error",
  title,
  onClose,
  className = "",
  children,
}: Props) {
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] leading-relaxed ${className}`}
      style={TONE[tone]}
      role={tone === "error" ? "alert" : "status"}
    >
      <ToneIcon tone={tone} />
      <div className="min-w-0 flex-1">
        {title && <div className="font-medium">{title}</div>}
        <div className={title ? "mt-0.5" : ""}>{children}</div>
      </div>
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
  );
}
