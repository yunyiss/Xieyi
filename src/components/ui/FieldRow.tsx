import type { ReactNode } from "react";

interface Props {
  label: string;
  /** 控件右侧的附加操作，例如"保存" */
  action?: ReactNode;
  /** 控件下方说明；会与标签右缘对齐 */
  hint?: string;
  className?: string;
  children: ReactNode;
}

/**
 * 设置里的"标签 + 控件"行。
 *
 * 标签宽度固定 64px（与设置抽屉历史样式一致），保证同一页里所有
 * 下拉、输入框左缘对齐。此前有的写 64、有的写 44，看起来像两套网格。
 */
export function FieldRow({
  label,
  action,
  hint,
  className = "",
  children,
}: Props) {
  return (
    <div className={className}>
      <div className="flex items-center gap-2 text-[12px]">
        <span
          className="w-16 shrink-0 whitespace-nowrap"
          style={{ color: "var(--text-muted)" }}
        >
          {label}
        </span>
        <div className="min-w-0 flex-1">{children}</div>
        {action}
      </div>
      {hint && (
        <p
          className="m-0 mt-1 pl-[72px] text-[11px] leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          {hint}
        </p>
      )}
    </div>
  );
}
