import type { CSSProperties, ReactNode } from "react";

export type BadgeTone = "neutral" | "brand" | "warning" | "danger";

const TONE: Record<BadgeTone, CSSProperties> = {
  neutral: {
    background: "transparent",
    border: "1px solid var(--border)",
    color: "var(--text-muted)",
  },
  brand: {
    background: "var(--brand-soft)",
    border: "none",
    color: "var(--brand-text)",
  },
  warning: {
    background: "var(--warning-soft)",
    border: "1px solid var(--warning-border)",
    color: "var(--warning)",
  },
  danger: {
    background: "color-mix(in srgb, var(--danger) 8%, transparent)",
    border: "1px solid color-mix(in srgb, var(--danger) 35%, var(--border))",
    color: "var(--danger)",
  },
};

interface Props {
  tone?: BadgeTone;
  /** 悬停说明，用于解释标签含义 */
  title?: string;
  className?: string;
  children: ReactNode;
}

/**
 * 状态徽章。
 *
 * 项目里此前有五种徽章写法（状态、家族、能力、兼容性、便携模式），
 * 圆角、字号、底色各不同。统一成一个组件后，只靠 `tone` 区分语义。
 */
export function Badge({
  tone = "neutral",
  title,
  className = "",
  children,
}: Props) {
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] leading-none ${className}`}
      style={TONE[tone]}
      title={title}
    >
      {children}
    </span>
  );
}
