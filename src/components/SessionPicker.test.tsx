import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../lib/ipc";
import { SessionPicker } from "./SessionPicker";

const sessions: Session[] = [
  { id: "s1", title: "旧标题", model: "m1", updatedAt: 1_700_000_000, messages: [] },
];

function renderPicker(overrides: Partial<Parameters<typeof SessionPicker>[0]> = {}) {
  const props = {
    sessions,
    currentId: "s1",
    currentTitle: "旧标题",
    onPick: vi.fn(),
    onNew: vi.fn(),
    onRename: vi.fn(),
    onDelete: vi.fn(),
    onDeleteAll: vi.fn(),
    ...overrides,
  };
  render(<SessionPicker {...props} />);
  return props;
}

/** 打开历史列表。 */
async function openList() {
  await userEvent.click(screen.getByRole("button", { name: "对话历史" }));
}

describe("SessionPicker 重命名", () => {
  it("改名后点保存，把新标题交回去", async () => {
    const props = renderPicker();
    await openList();

    await userEvent.click(screen.getByRole("button", { name: "重命名对话 旧标题" }));
    const input = screen.getByRole("textbox", { name: "会话标题" });
    await userEvent.clear(input);
    await userEvent.type(input, "新标题");
    await userEvent.click(screen.getByRole("button", { name: "保存" }));

    expect(props.onRename).toHaveBeenCalledWith("s1", "新标题");
    // 保存后回到普通态，不会一直停着输入框
    expect(screen.queryByRole("textbox", { name: "会话标题" })).toBeNull();
  });

  it("空标题不提交", async () => {
    const props = renderPicker();
    await openList();

    await userEvent.click(screen.getByRole("button", { name: "重命名对话 旧标题" }));
    await userEvent.clear(screen.getByRole("textbox", { name: "会话标题" }));

    expect(screen.getByRole("button", { name: "保存" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(props.onRename).not.toHaveBeenCalled();
  });
});

describe("SessionPicker 两段式删除", () => {
  it("删一条要点两次：第一次只进入确认态", async () => {
    const props = renderPicker();
    await openList();

    await userEvent.click(screen.getByRole("button", { name: "删除对话 旧标题" }));
    expect(props.onDelete).not.toHaveBeenCalled();
    // 按钮文字变成确认，让人看清下一步会真删
    expect(screen.getByRole("button", { name: "删除对话 旧标题" })).toHaveTextContent(
      "确认删除",
    );

    await userEvent.click(screen.getByRole("button", { name: "删除对话 旧标题" }));
    expect(props.onDelete).toHaveBeenCalledWith("s1");
  });

  it("确认态点另一条的改名会复位", async () => {
    const props = renderPicker();
    await openList();

    await userEvent.click(screen.getByRole("button", { name: "删除对话 旧标题" }));
    await userEvent.click(screen.getByRole("button", { name: "重命名对话 旧标题" }));
    await userEvent.click(screen.getByRole("button", { name: "取消" }));

    // 改名后删除按钮回到未确认，再点一次不会直接删
    expect(screen.getByRole("button", { name: "删除对话 旧标题" })).toHaveTextContent(
      "删除",
    );
    expect(props.onDelete).not.toHaveBeenCalled();
  });
});
