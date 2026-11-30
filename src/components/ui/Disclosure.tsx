import { useState, type CSSProperties, type ReactNode } from "react";

interface Props {
  label: string;
  /** 标题右侧的简短说明，告诉用户点开能看到什么 */
  hint?: string;
  defaultOpen?: boolean;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * 可展开区块。
 *
 * 与"推荐模型"使用同一套交互：整行可点、左侧箭头、右侧一句说明。
 * 早先"子目录"只是一个朴素的 `▶ 子目录`，看起来像普通文本，
 * 用户根本不知道它能点；这里把它做成明确的按钮行。
 *
 * 内容始终挂载，只用 `display:none` 收起——这样展开状态的子元素
 * 不会因为卸载而丢失，也方便外部用文本查询做测试。
 */
export function Disclosure({
  label,
  hint,
  defaultOpen = false,
  className = "",
  style,
  children,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className={className} style={style}>
      <button
        type="button"
        data-variant="ghost"
        className="btn flex w-full items-center gap-2 rounded-md px-1 py-1.5 text-left"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={open ? `收起${label}` : `展开${label}`}
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden
          className="shrink-0 opacity-60 transition-transform"
          style={{ transform: open ? "rotate(90deg)" : "none" }}
        >
          <path
            d="m9 6 6 6-6 6"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span className="shrink-0 text-[12px]" style={{ color: "var(--text)" }}>
          {label}
        </span>
        {hint && (
          <span
            className="min-w-0 truncate text-[10px]"
            style={{ color: "var(--text-muted)" }}
          >
            {hint}
          </span>
        )}
      </button>

      <div style={{ display: open ? undefined : "none" }}>{children}</div>
    </div>
  );
}
