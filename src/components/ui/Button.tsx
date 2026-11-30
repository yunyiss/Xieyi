import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from "react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const SIZE: Record<ButtonSize, string> = {
  sm: "h-7 rounded-md px-2 text-[11px]",
  md: "h-8 rounded-lg px-3 text-[12px]",
  lg: "h-10 rounded-lg px-4 text-[13px]",
};

interface Props
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}

/**
 * 统一按钮。
 *
 * 变体颜色定义在 `index.css` 的 `.btn[data-variant]` 里，不用内联样式：
 * 内联背景色会盖掉 `:hover`，造成"能点但划过没反应"。
 *
 * 这里的 `size` 只控制高度、圆角与字号；宽度由内容或 className 决定，
 * 不把宽度写死，避免"确认重装"这类文案一长就把整行撑开。
 */
export function Button({
  variant = "secondary",
  size = "md",
  className = "",
  style,
  children,
  ...rest
}: Props) {
  return (
    <button
      type="button"
      className={`btn inline-flex shrink-0 items-center justify-center gap-1.5 font-medium disabled:opacity-50 ${SIZE[size]} ${className}`}
      data-variant={variant}
      style={style}
      {...rest}
    >
      {children}
    </button>
  );
}
