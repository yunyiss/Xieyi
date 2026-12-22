import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../lib/ipc";
import { TranslateToolbar } from "./TranslateToolbar";

vi.mock("../lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/ipc")>();
  return {
    ...actual,
    abort: vi.fn(async () => {}),
  };
});

function renderToolbar(models: ipc.RouterModel[]) {
  render(
    <TranslateToolbar
      source="auto"
      target="zh"
      model="m1"
      models={models}
      actual={null}
      onSource={() => {}}
      onTarget={() => {}}
      onModel={() => {}}
    />,
  );
}

describe("TranslateToolbar 让位", () => {
  beforeEach(() => {
    vi.mocked(ipc.abort).mockReset();
    vi.mocked(ipc.abort).mockResolvedValue();
  });

  it("有驻留模型时，模型行右侧出现「让位」", async () => {
    renderToolbar([{ id: "m1", state: "loaded" }]);

    await userEvent.click(screen.getByTitle("m1"));
    const release = await screen.findByRole("button", { name: /让位/ });
    await userEvent.click(release);

    expect(ipc.abort).toHaveBeenCalledWith("m1");
  });

  it("没有驻留模型时不出现让位", async () => {
    renderToolbar([{ id: "m1", state: "unloaded" }]);

    await userEvent.click(screen.getByTitle("m1"));
    expect(screen.queryByRole("button", { name: /让位/ })).toBeNull();
  });

  it("让位失败时行内显示失败", async () => {
    vi.mocked(ipc.abort).mockRejectedValue(new Error("卸载失败"));
    renderToolbar([{ id: "m1", state: "loaded" }]);

    await userEvent.click(screen.getByTitle("m1"));
    await userEvent.click(await screen.findByRole("button", { name: /让位/ }));

    expect(await screen.findByText("让位失败")).toBeInTheDocument();
  });
});
