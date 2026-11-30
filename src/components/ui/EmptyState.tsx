import type { ReactNode } from "react";

interface Props {
  title: string;
  description?: string;
  /** 一个主操作即可；空状态不是功能面板 */
  action?: ReactNode;
  icon?: ReactNode;
  className?: string;
}

/**
 * 空状态。
 *
 * 统一"标题 + 一句说明 + 一个操作"。此前有的写两段解释、有的
 * 只有一个按钮、有的完全空白，用户不知道这里本来应该有什么。
 */
export function EmptyState({
  title,
  description,
  action,
  icon,
  className = "",
}: Props) {
  return (
    <div
      className={`flex flex-col items-center justify-center gap-2 px-4 text-center ${className}`}
    >
      {icon}
      <p className="m-0 text-[13px]" style={{ color: "var(--text-muted)" }}>
        {title}
      </p>
      {description && (
        <p
          className="m-0 max-w-[420px] text-[12px] leading-relaxed"
          style={{ color: "var(--text-muted)", opacity: 0.78 }}
        >
          {description}
        </p>
      )}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
