import type { RouterModel } from "../lib/ipc";
import { SOURCE_LANGUAGES, TARGET_LANGUAGES } from "../lib/languages";
import { ModelLoadInfoChip, type LoadActual } from "./ModelLoadInfoChip";
import { ModelStateBadge, stateLabel } from "./ModelStateBadge";
import { Select } from "./Select";

interface Props {
  source: string;
  target: string;
  model: string;
  models: RouterModel[];
  actual: LoadActual | null;
  onSource: (value: string) => void;
  onTarget: (value: string) => void;
  onModel: (value: string) => void;
  /** 批量任务运行中：语言与模型都不允许改 */
  disabled?: boolean;
}

/**
 * 翻译页与批量页共用的工具栏。
 *
 * 两页此前是同一段 JSX 复制两份（语言对 + 模型 + 状态徽章 + 加载信息），
 * 改一处很容易漏另一处。抽出来后结构、禁用态、状态标签天然一致。
 */
export function TranslateToolbar({
  source,
  target,
  model,
  models,
  actual,
  onSource,
  onTarget,
  onModel,
  disabled = false,
}: Props) {
  const currentState =
    models.find((m) => m.id === model)?.state ?? "unloaded";

  return (
    <div className="flex flex-nowrap items-center gap-2">
      <Select
        className="w-[112px] shrink-0"
        value={source}
        options={SOURCE_LANGUAGES}
        onChange={onSource}
        disabled={disabled}
        title="原文语言"
      />

      <span
        className="shrink-0 text-[12px]"
        style={{ color: "var(--text-muted)" }}
      >
        →
      </span>

      <Select
        className="w-[104px] shrink-0"
        value={target}
        options={TARGET_LANGUAGES}
        onChange={onTarget}
        disabled={disabled}
        title="译文语言"
      />

      <span
        className="mx-0.5 h-5 w-px shrink-0"
        style={{ background: "var(--border)" }}
      />

      <Select
        className="min-w-0 flex-1"
        value={model}
        options={models.map((m) => ({
          value: m.id,
          label: m.id,
          hint: stateLabel(m.state),
        }))}
        onChange={onModel}
        disabled={disabled || models.length === 0}
        placeholder="未发现模型"
        title={model || "未发现模型"}
      />

      <ModelStateBadge state={currentState} />
      <ModelLoadInfoChip actual={actual} model={model} />
    </div>
  );
}
