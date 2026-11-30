import type { ButtonHTMLAttributes, ReactNode } from "react";

interface Props
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  /** 读屏名称，同时作为默认悬停提示 */
  label: string;
  size?: "sm" | "md";
  /** 是否使用可见边框；工具栏上的图标按钮通常需要 */
  bordered?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * 图标按钮。
 *
 * 强制 `aria-label`，避免出现"只有一个小叉、读屏读不出来"的按钮。
 * 尺寸与 Button 对齐：sm = 28、md = 32。
 */
export function IconButton({
  label,
  size = "md",
  bordered = false,
  className = "",
  children,
  title,
  ...rest
}: Props) {
  const box = size === "sm" ? "h-7 w-7 rounded-md" : "h-8 w-8 rounded-lg";

  return (
    <button
      type="button"
      className={`btn inline-flex shrink-0 items-center justify-center ${box} ${
        bordered ? "border" : ""
      } ${className}`}
      data-variant={bordered ? "secondary" : "ghost"}
      aria-label={label}
      title={title ?? label}
      {...rest}
    >
      {children}
    </button>
  );
}
