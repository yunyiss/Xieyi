import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Alert } from "./Alert";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { Disclosure } from "./Disclosure";
import { EmptyState } from "./EmptyState";
import { FieldRow } from "./FieldRow";
import { IconButton } from "./IconButton";
import { Progress } from "./Progress";
import { Section } from "./Section";
import { Toast } from "./Toast";

describe("ui primitives", () => {
  it("Button 暴露 variant 并支持禁用", () => {
    render(
      <Button variant="primary" disabled>
        保存
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "保存" });
    expect(btn).toBeDisabled();
    expect(btn.getAttribute("data-variant")).toBe("primary");
  });

  it("IconButton 必须有读屏名称", () => {
    render(<IconButton label="关闭设置">×</IconButton>);
    expect(screen.getByRole("button", { name: "关闭设置" })).toBeInTheDocument();
  });

  it("Badge 按语义渲染文案", () => {
    render(<Badge tone="warning">部分内存</Badge>);
    expect(screen.getByText("部分内存")).toBeInTheDocument();
  });

  it("Section 渲染标题、说明与右侧操作", () => {
    render(
      <Section
        title="空闲释放"
        description="模型闲置后自动释放显存"
        action={<button>刷新</button>}
      >
        <div>内容</div>
      </Section>,
    );
    expect(screen.getByText("空闲释放")).toBeInTheDocument();
    expect(screen.getByText("模型闲置后自动释放显存")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "刷新" })).toBeInTheDocument();
  });

  it("FieldRow 渲染标签与说明", () => {
    render(
      <FieldRow label="释放时机" hint="下次请求会重新加载模型">
        <input aria-label="释放时机" />
      </FieldRow>,
    );
    expect(screen.getByText("释放时机")).toBeInTheDocument();
    expect(screen.getByText("下次请求会重新加载模型")).toBeInTheDocument();
  });

  it("Alert 错误用 alert 角色，提示用 status", () => {
    const { rerender } = render(<Alert tone="error">引擎未启动</Alert>);
    expect(screen.getByRole("alert")).toHaveTextContent("引擎未启动");

    rerender(<Alert tone="info">已保存</Alert>);
    expect(screen.getByRole("status")).toHaveTextContent("已保存");
  });

  it("Alert 可以关闭", async () => {
    const onClose = vi.fn();
    render(
      <Alert tone="error" onClose={onClose}>
        出错了
      </Alert>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "关闭提示" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("Toast 没有消息时不渲染", () => {
    const { container } = render(<Toast message={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("Toast 显示消息并带状态角色", () => {
    render(<Toast message="来自缓存" tone="success" />);
    expect(screen.getByRole("status")).toHaveTextContent("来自缓存");
  });

  it("Progress 暴露无障碍进度值", () => {
    render(<Progress value={25} max={100} label="引擎下载进度" />);
    const bar = screen.getByRole("progressbar", { name: "引擎下载进度" });
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
  });

  it("Disclosure 默认收起，点击后展开且 aria 状态同步", async () => {
    render(
      <Disclosure label="子目录" hint="配置、会话、日志">
        <div>config.json</div>
      </Disclosure>,
    );
    const trigger = screen.getByRole("button", { name: /子目录/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("config.json")).not.toBeVisible();

    await userEvent.setup().click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("config.json")).toBeVisible();
  });

  it("EmptyState 渲染说明与操作", () => {
    render(
      <EmptyState
        title="还没有模型"
        description="把一个 .gguf 文件放进模型目录"
        action={<button>选择目录</button>}
      />,
    );
    expect(screen.getByText("还没有模型")).toBeInTheDocument();
    expect(screen.getByText("把一个 .gguf 文件放进模型目录")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "选择目录" })).toBeInTheDocument();
  });
});
