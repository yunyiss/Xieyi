import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it } from "vitest";
import { useFocusTrap } from "./useFocusTrap";

function Trap() {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, true);
  return (
    <div ref={ref}>
      <button data-autofocus>第一</button>
      <button>最后</button>
    </div>
  );
}

describe("useFocusTrap", () => {
  /**
   * 真实问题：点「设置」打开抽屉后，焦点其实还留在背景按钮上，
   * 第一下 Tab 会跑到遮罩后面；背景被盖住，看起来像"Tab 没反应"。
   *
   * 这里锁住三件事：打开即聚焦、末项 Tab 回首项、首项 Shift+Tab 回末项。
   */
  it("打开时聚焦，Tab 在首尾之间循环", async () => {
    render(
      <>
        <button>外部</button>
        <Trap />
      </>,
    );

    const first = screen.getByRole("button", { name: "第一" });
    const last = screen.getByRole("button", { name: "最后" });

    await waitFor(() => expect(first).toHaveFocus());

    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();

    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
  });
});
