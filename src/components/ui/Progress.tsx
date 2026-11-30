interface Props {
  value: number;
  max?: number;
  /** 高度，默认 6px（统一值） */
  height?: number;
  /** 进行中用品牌色，已暂停/辅助进度用中性色 */
  tone?: "brand" | "muted";
  /** 读屏名称，例如"引擎下载进度" */
  label?: string;
  className?: string;
}

/** 统一进度条：高度、底色、圆角、过渡都只在这里定义。 */
export function Progress({
  value,
  max = 100,
  height = 6,
  tone = "brand",
  label,
  className = "",
}: Props) {
  const pct =
    Number.isFinite(max) && max > 0
      ? Math.min(100, Math.max(0, (value / max) * 100))
      : 0;

  return (
    <div
      className={`overflow-hidden rounded-full ${className}`}
      style={{ height, background: "var(--surface-muted)" }}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      aria-label={label}
    >
      <div
        className="h-full rounded-full transition-[width] duration-200"
        style={{
          width: `${pct}%`,
          background: tone === "muted" ? "var(--text-muted)" : "var(--brand)",
        }}
      />
    </div>
  );
}
