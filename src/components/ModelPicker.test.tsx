import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../lib/ipc";
import { ModelPicker } from "./ModelPicker";

vi.mock("../lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/ipc")>();
  return {
    ...actual,
    abort: vi.fn(async () => {}),
    thinkingTiers: vi.fn(async () => []),
  };
});

function renderPicker(models: ipc.RouterModel[]) {
  render(
    <ModelPicker
      models={models}
      model="m1"
      onModel={() => {}}
      thinking="off"
      onThinking={() => {}}
      thinkingSupported={false}
    />,
  );
}

describe("ModelPicker 让位", () => {
  beforeEach(() => {
    vi.mocked(ipc.abort).mockReset();
    vi.mocked(ipc.abort).mockResolvedValue();
  });

  it("已加载的模型行可以单独让位", async () => {
    renderPicker([{ id: "m1", state: "loaded" }]);

    await userEvent.click(
      screen.getByRole("button", { name: "模型与思考强度" }),
    );
    await userEvent.click(screen.getByText("模型"));

    const release = await screen.findByRole("button", { name: /让位/ });
    await userEvent.click(release);

    expect(ipc.abort).toHaveBeenCalledWith("m1");
  });

  it("没有驻留模型时不出现让位", async () => {
    renderPicker([{ id: "m1", state: "unloaded" }]);

    await userEvent.click(
      screen.getByRole("button", { name: "模型与思考强度" }),
    );
    await userEvent.click(screen.getByText("模型"));

    expect(screen.queryByRole("button", { name: /让位/ })).toBeNull();
  });
});
