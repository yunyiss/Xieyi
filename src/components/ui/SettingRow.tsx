import type { ReactNode } from "react";

interface Props {
  label: string;
  /** 控件下方的一行说明：写收益，控制在一行内 */
  hint?: string;
  /** 与前一行之间画分隔线 */
  divider?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * 设置列表里的"属性行"。
 *
 * 与 `FieldRow` 的区别：控件固定宽度并靠右，不再把下拉拉满整行。
 * 早先整行下拉在文字很短时会留下大片空白，看起来像"中间空了一块"；
 * 固定宽度后，标签在左、控件在右，视觉重心稳定，也更像系统设置。
 */
export function SettingRow({
  label,
  hint,
  divider = false,
  className = "",
  children,
}: Props) {
  return (
    <div
      className={`py-2.5 ${divider ? "border-t" : ""} ${className}`}
      style={divider ? { borderColor: "var(--border)" } : undefined}
    >
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 text-[12px]" style={{ color: "var(--text)" }}>
          {label}
        </span>
        <div className="w-[200px] max-w-[58%] shrink-0">{children}</div>
      </div>
      {hint && (
        <p
          className="m-0 mt-1 text-[11px] leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
