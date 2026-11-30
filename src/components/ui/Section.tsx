import type { ReactNode } from "react";

interface Props {
  title: string;
  /** 标题下的一句话说明：写收益，不写实现 */
  description?: string;
  /** 标题行右侧的操作（按钮/状态） */
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}

/**
 * 设置分组。
 *
 * 统一"标题 + 说明 + 内容"的间距。此前每个区块各自写
 * `mb-4 / mb-3 / mt-4`，滚动时节奏完全乱掉。
 */
export function Section({
  title,
  description,
  action,
  className = "",
  children,
}: Props) {
  return (
    <section className={`mb-6 last:mb-0 ${className}`}>
      <div className="mb-2 flex items-baseline gap-2">
        <h3 className="section-title m-0">{title}</h3>
        {action && <div className="ml-auto flex items-center gap-2">{action}</div>}
      </div>
      {description && (
        <p
          className="m-0 mb-2 text-[11px] leading-relaxed"
          style={{ color: "var(--text-muted)" }}
        >
          {description}
        </p>
      )}
      {children}
    </section>
  );
}
