import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWebview } from "@tauri-apps/api/webview";

/**
 * 引擎选择的两块共用件：一个「选择引擎 ▾」菜单 + 原生拖放。
 *
 * 首次引导（`Onboarding`）和设置抽屉（`ModelDrawer`）都要这套能力。
 * 早先两边各写一遍，引导层就漏了「选目录」和拖拽——用户明明是同一件事，
 * 换个入口就得多点两级目录。抽出来之后两边行为天然一致。
 */

/**
 * 监听原生拖放，把 llama-server 或其安装目录拖进窗口。
 *
 * 返回 `over` 供界面显示提示层。只在 `active` 时订阅：设置抽屉可以
 * 只在「引擎」页接管拖放，不影响别的页。
 */
export function useEngineDrop(active: boolean, onPath: (path: string) => void) {
  const [over, setOver] = useState(false);
  // 处理函数每次渲染都会重建（要用最新的 busy/状态），用 ref 转发，
  // 避免为了拿最新闭包反复订阅/注销
  const handler = useRef(onPath);
  handler.current = onPath;

  useEffect(() => {
    if (!active) {
      setOver(false);
      return;
    }

    let un: UnlistenFn | null = null;
    let dead = false;

    try {
      getCurrentWebview()
        .onDragDropEvent((event) => {
          const payload = event.payload;
          if (payload.type === "enter" || payload.type === "over") {
            setOver(true);
          } else if (payload.type === "leave") {
            setOver(false);
          } else if (payload.type === "drop") {
            setOver(false);
            const path = payload.paths[0];
            if (path) handler.current(path);
          }
        })
        .then((fn) => {
          // 关闭/切页常发生在订阅兑现之前，补一次注销，
          // 否则每开一次就多一个监听器
          if (dead) fn();
          else un = fn;
        });
    } catch {
      // 非 Tauri 环境（纯浏览器预览）没有原生拖放，忽略
    }

    return () => {
      dead = true;
      un?.();
    };
  }, [active]);

  return over;
}

/** 拖拽悬停时的整窗提示层。 */
export function EngineDropOverlay({ show }: { show: boolean }) {
  if (!show) return null;

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[60] flex items-center justify-center"
      style={{
        background: "color-mix(in srgb, var(--brand) 12%, transparent)",
        border: "3px dashed var(--brand)",
      }}
    >
      <span
        className="rounded-xl px-4 py-2 text-[13px]"
        style={{
          background: "var(--surface)",
          color: "var(--brand-text)",
          boxShadow: "var(--shadow-3)",
        }}
      >
        松开即可使用这个引擎
      </span>
    </div>
  );
}

interface MenuProps {
  disabled?: boolean;
  /** 精确选一个可执行文件 */
  onFile: () => void;
  /** 选一个安装目录，由后端自动定位 llama-server */
  onDir: () => void;
  /** 可选：重新扫描本机。引导层默认已自动扫过，可以不传 */
  onScan?: () => void;
  scanLabel?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * 「选择引擎 ▾」：一个入口收三种选法。
 *
 * 排列按用户知道多少：我知道精确文件 → 我只有目录 → 我懒得找。
 */
export function EngineSelectMenu({
  disabled = false,
  onFile,
  onDir,
  onScan,
  scanLabel = "扫描本机",
  className,
  style,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    /*
     * Esc 先收下拉，不能顺手把外面的抽屉/引导层也关掉。
     *
     * 父级通常也在 window 上监听 Esc（设置抽屉就是这么关的），
     * 而 window 上的监听按注册顺序触发。这里用捕获阶段 + 
     * stopImmediatePropagation，保证下拉打开时那次 Esc 只关下拉。
     */
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
    };

    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", esc, true);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  const row = (label: string, action: () => void) => (
    <button
      className="row flex w-full items-center px-3 py-2 text-left text-[12px]"
      style={{ color: "var(--text)" }}
      onClick={() => {
        setOpen(false);
        action();
      }}
    >
      {label}
    </button>
  );

  return (
    <div ref={ref} className="relative">
      <button
        className={className}
        data-variant="secondary"
        style={style}
        onClick={() => setOpen((v) => !v)}
        disabled={disabled}
        aria-expanded={open}
        aria-label="选择引擎"
      >
        选择引擎 ▾
      </button>
      {open && (
        <div className="popover absolute left-0 top-full z-30 mt-1.5 w-[248px] p-1.5">
          {row("选择可执行文件…", onFile)}
          {row("选择安装目录（自动定位）", onDir)}
          {onScan && row(scanLabel, onScan)}
        </div>
      )}
    </div>
  );
}
