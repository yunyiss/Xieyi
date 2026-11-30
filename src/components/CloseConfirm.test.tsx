import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../lib/ipc";
import { CloseConfirm } from "./CloseConfirm";

/**
 * 关闭确认框。
 *
 * 它是"点 X"之后唯一的落点：按钮接错或参数传错，表现就是
 * 「点了没反应」或「没记住选择」，而用户下一次关窗还会再踩一遍。
 */

/** 后端发来的"要关闭了"事件回调。 */
const closeEvent = vi.hoisted(() => ({
  cb: null as (() => void) | null,
}));

vi.mock("../lib/ipc", () => ({
  onCloseRequested: vi.fn(async (cb: () => void) => {
    closeEvent.cb = cb;
    return () => {
      closeEvent.cb = null;
    };
  }),
  resolveClose: vi.fn(async () => {}),
}));

const resolveMock = vi.mocked(ipc.resolveClose);

/** 渲染并触发一次"用户点了关闭按钮"。 */
async function openDialog() {
  render(<CloseConfirm />);
  await waitFor(() => expect(closeEvent.cb).not.toBeNull());
  act(() => closeEvent.cb?.());
  return screen.findByRole("dialog");
}

beforeEach(() => {
  vi.clearAllMocks();
  closeEvent.cb = null;
});

describe("CloseConfirm", () => {
  it("询问时弹出确认框，默认不记住", async () => {
    const user = userEvent.setup();
    const dialog = await openDialog();

    expect(dialog).toBeInTheDocument();
    expect(screen.getByText("要退出 Xieyi 写意吗？")).toBeInTheDocument();
    expect(
      screen.getByRole("switch", { name: "不再询问" }),
    ).toHaveAttribute("aria-checked", "false");

    await user.click(screen.getByText("后台运行"));
    expect(resolveMock).toHaveBeenCalledWith("tray", false);
  });

  it("勾选不再询问后退出，会把选择固定下来", async () => {
    const user = userEvent.setup();
    await openDialog();

    await user.click(screen.getByRole("switch", { name: "不再询问" }));
    await user.click(screen.getByText("退出程序"));

    expect(resolveMock).toHaveBeenCalledWith("quit", true);
  });

  it("取消不会触发任何关闭动作，框也消失", async () => {
    const user = userEvent.setup();
    await openDialog();

    await user.click(screen.getByText("取消"));

    expect(resolveMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
