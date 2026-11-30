import type {
  AppInfo,
  RuntimeStatus,
  ServiceStatus,
  Settings,
} from "../lib/ipc";

interface Props {
  info: AppInfo | null;
  runtime: RuntimeStatus | null;
  service: ServiceStatus | null;
  settings: Settings | null;
}

function Dot({ on }: { on: boolean }) {
  return (
    <i
      className="inline-block size-2 shrink-0 rounded-full transition-colors"
      style={{
        background: on ? "var(--brand)" : "var(--border-strong)",
        boxShadow: on ? "0 0 0 3px color-mix(in srgb, var(--brand) 16%, transparent)" : "none",
      }}
    />
  );
}

/** 底部状态条：运行时 / 引擎 / 驻留 / 释放策略。 */
export function StatusBar({ info, runtime, service, settings }: Props) {
  const loaded = service?.loaded ?? [];
  const running = Boolean(service?.running);

  const ttlLabel =
    settings == null
      ? "—"
      : settings.ttlSecs === 0
        ? "不自动释放"
        : settings.ttlSecs < 60
          ? `空闲 ${settings.ttlSecs} 秒释放`
          : `空闲 ${Math.round(settings.ttlSecs / 60)} 分钟释放`;

  const layersLabel =
    settings == null
      ? "—"
      : settings.gpuLayers === 1001
        ? "自动档"
        : settings.gpuLayers === 0
          ? "纯 CPU"
          : settings.gpuLayers >= 999
            ? "全 GPU"
            : `混合 ${settings.gpuLayers} 层`;

  const osLabel = info
    ? ({ windows: "Windows", linux: "Linux", macos: "macOS" } as Record<
        string,
        string
      >)[info.os] ?? info.os
    : null;

  return (
    <footer
      className="flex shrink-0 items-center gap-4 border-t px-4 py-2 text-[11px]"
      style={{
        borderColor: "var(--border)",
        color: "var(--text-muted)",
        background: "color-mix(in srgb, var(--surface) 70%, transparent)",
      }}
    >
      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <Dot on={Boolean(runtime?.installed)} />
        {runtime?.installed
          ? `推理引擎 ${runtime.version} · ${runtime.backend}`
          : "推理引擎未安装"}
      </span>

      <span className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
        <Dot on={running} />
        {running ? `引擎运行中 · 端口 ${service?.port ?? ""}` : "引擎未启动"}
      </span>

      {/* 窄窗优先保留引擎状态；模型与释放策略按宽度逐级显示 */}
      <span
        className="hidden min-w-0 items-center gap-1.5 md:flex"
        title={loaded.join(", ")}
      >
        <Dot on={loaded.length > 0} />
        <span className="max-w-[220px] truncate">
          {loaded.length > 0 ? `驻留 ${loaded.join(", ")}` : "模型未加载"}
        </span>
      </span>

      <span className="hidden shrink-0 whitespace-nowrap lg:inline">
        {ttlLabel} · {layersLabel}
      </span>

      <span className="ml-auto shrink-0 whitespace-nowrap">
        {info ? `${osLabel} / ${info.arch} · v${info.version}` : "读取环境…"}
      </span>
    </footer>
  );
}
