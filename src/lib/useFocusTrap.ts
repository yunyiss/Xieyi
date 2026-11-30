import { useEffect, type RefObject } from "react";

const FOCUSABLE = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

/**
 * 把键盘焦点限制在一个浮层里。
 *
 * 为什么需要：设置抽屉与关闭确认框都是 fixed 浮层，但背景页面仍然在
 * DOM 里、仍然可聚焦。点「设置」打开抽屉后，焦点其实还留在背景按钮上，
 * 第一下 Tab 会按文档顺序跑到遮罩后面；因为背景被遮住，焦点环几乎看不见，
 * 用户会觉得"Tab 没反应"。
 *
 * 这个 hook 做三件事：
 * 1. 打开时把焦点移进浮层（优先 `[data-autofocus]`，否则第一个可聚焦元素）
 * 2. Tab / Shift+Tab 在首尾之间循环，不跑出去
 * 3. 关闭时把焦点还给打开它的那个元素
 */
export function useFocusTrap<T extends HTMLElement>(
  ref: RefObject<T | null>,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const root = ref.current;
    if (!root) return;

    const previous = document.activeElement as HTMLElement | null;

    const focusables = () =>
      Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE));

    const first =
      root.querySelector<HTMLElement>("[data-autofocus]") ??
      focusables()[0] ??
      root;

    // 等浮层完成这一帧渲染再聚焦，避免刚挂载时元素还没就位
    const timer = window.setTimeout(() => first.focus(), 0);

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        e.preventDefault();
        return;
      }

      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const current = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (current === firstEl || !root.contains(current)) {
          e.preventDefault();
          lastEl.focus();
        }
      } else if (current === lastEl || !root.contains(current)) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    root.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
  }, [ref, active]);
}
