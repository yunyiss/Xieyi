import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../lib/ipc";
import { Translate } from "./Translate";

/**
 * 翻译页组件测试：不连 Tauri，`lib/ipc` 全部打桩。
 * 重点是确认界面选择（风格/语言/模型）确实进了请求，译文能落回页面。
 */
/**
 * onModelState 的回调，由 mock 捕获。
 * 测试用它模拟"引擎报告模型状态变化"。
 */
let modelStateCb: ((p: { model: string; state: string }) => void) | null = null;

/**
 * 一个最小可用的模型画像。
 *
 * 页面启动走 `listLocalModels`（纯扫目录，不拉引擎），桩要给完整对象——
 * 只有 `id` 真正会被用到，其余字段给安全默认值。
 *
 * 放在 `vi.mock` **外面**：工厂会被提升到文件顶部，那里引用不到
 * 模块级 `const`。默认值统一由 `beforeEach` 注入。
 */
const LOCAL_MODEL = {
  id: "demo.gguf",
  path: "C:/models/demo.gguf",
  sizeMb: 1024,
  ctxSize: 4096,
  trainedCtx: 4096,
  supportsThinking: false,
  thinking: "off" as const,
  chatCapable: true,
  family: "通用",
  unsupportedReason: null,
  chatAuto: true,
  chatOverridden: false,
};

vi.mock("../lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/ipc")>();

  const noop = async () => () => {};

  return {
    ...actual,
    getRuntimeStatus: vi.fn(async () => ({
      installed: true,
      version: "b11714",
      backend: "vulkan",
      serverPath: "C:/llama/llama-server.exe",
      modelsDir: "C:/models",
      partialBytes: 0,
    })),
    startService: vi.fn(async () => ({
      running: true,
      port: 8080,
      loaded: [],
      modelsDir: "C:/models",
      partialBytes: 0,
    })),
    getServiceStatus: vi.fn(async () => ({
      running: true,
      port: 8080,
      loaded: [],
      modelsDir: "C:/models",
      partialBytes: 0,
    })),
    stopService: vi.fn(async () => {}),
    // 默认给空数组：真实默认值由 `beforeEach` 统一恢复。
    // 工厂被 `vi.mock` 提升到文件顶部，此处不能引用外部的 `LOCAL_MODEL`
    // （那时它还没初始化）。
    listLocalModels: vi.fn(async () => []),
    newRequestId: vi.fn(() => "req-1"),
    translate: vi.fn(),
    abort: vi.fn(async () => {}),
    installRuntime: vi.fn(),
    setManualRuntime: vi.fn(),
    openModelsDir: vi.fn(),
    setModelsDir: vi.fn(),
    // 捕获回调，供「状态不被重置」那条测试驱动
    onModelState: vi.fn(async (cb: (p: unknown) => void) => {
      modelStateCb = cb as typeof modelStateCb;
      return () => {};
    }),
    onQualityReport: vi.fn(noop),
    onRuntimeProgress: vi.fn(noop),
    onToken: vi.fn(noop),
    onTranslateProgress: vi.fn(noop),
  };
});

const translateMock = vi.mocked(ipc.translate);

beforeEach(() => {
  vi.clearAllMocks();

  // **恢复默认实现**，不能只 clearAllMocks。
  //
  // `clearAllMocks()` 只清调用记录，不清 `mockResolvedValue` 设过的实现。
  // 某个用例把 `listLocalModels` 改成返回 `[]` 之后，后面的用例会一直拿到
  // 空列表，于是"能翻译"的用例全部因为没模型而失败。
  vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
    installed: true,
    version: "b11714",
    backend: "vulkan",
    serverPath: "C:/llama/llama-server.exe",
    modelsDir: "C:/models",
    partialBytes: 0,
  });
  vi.mocked(ipc.listLocalModels).mockResolvedValue([LOCAL_MODEL]);
});

describe("Translate · 未配置提示", () => {
  /**
   * 这组测试覆盖一个曾经写死文案的 bug：
   *
   * 引擎已配好、只是缺模型时，顶部仍显示「还没配置好引擎或模型」——
   * 引擎明明配好了，用户会以为连引擎都丢了。
   *
   * 现在文案取自 `readiness.hint`，会区分缺什么。
   */

  it("引擎已配好、缺模型时，提示说的是「没有 .gguf」而不是「引擎或模型」", async () => {
    vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
      installed: true,
      version: "b11714",
      backend: "vulkan",
      serverPath: "D:/runtime/llama-server.exe",
      modelsDir: "D:/models",
      partialBytes: 0,
    });
    vi.mocked(ipc.listLocalModels).mockResolvedValue([]);

    render(<Translate />);

    // 准确指出缺的是模型。翻译页不知道目录设没设过（它只扫模型、
    // 不读 AppInfo），所以 hint 用中性措辞「还没有可用的模型」，
    // 而不是断言目录为空。
    expect(
      await screen.findByText(/还没有可用的模型/),
    ).toBeInTheDocument();
    // 不能说"引擎或模型"——引擎是好的
    expect(screen.queryByText(/引擎或模型/)).toBeNull();
  });

  it("缺模型时按钮叫「去添加模型」，并把 need=models 交给父级", async () => {
    // 父级据此打开设置抽屉的模型页，而不是全屏首启引导。
    // 后者看起来像"重新来一遍"，实际配置并没丢。
    const onOpenSetup = vi.fn();
    vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
      installed: true,
      version: "b11714",
      backend: "vulkan",
      serverPath: "D:/runtime/llama-server.exe",
      modelsDir: "D:/models",
      partialBytes: 0,
    });
    vi.mocked(ipc.listLocalModels).mockResolvedValue([]);

    render(<Translate onOpenSetup={onOpenSetup} />);

    const btn = await screen.findByRole("button", { name: /去添加模型/ });
    await userEvent.click(btn);

    expect(onOpenSetup).toHaveBeenCalledWith("models");
  });

  it("缺引擎时按钮叫「去配置」，并传 need=engine（走首启引导）", async () => {
    const onOpenSetup = vi.fn();
    vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
      installed: false,
      version: null,
      backend: null,
      serverPath: null,
      modelsDir: "D:/models",
      partialBytes: 0,
    });

    render(<Translate onOpenSetup={onOpenSetup} />);

    const btn = await screen.findByRole("button", { name: /去配置/ });
    await userEvent.click(btn);

    expect(onOpenSetup).toHaveBeenCalledWith("engine");
  });
});

describe("Translate", () => {
  it("把所选语言带进请求，并把译文显示出来", async () => {
    translateMock.mockResolvedValue({ text: "你好，世界", fromCache: false, segments: [] });

    const user = userEvent.setup();
    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());

    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello world",
    );

    await user.click(run);

    expect(await screen.findByText("你好，世界")).toBeInTheDocument();
    expect(translateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        requestId: "req-1",
        model: "demo.gguf",
        source: "auto",
        target: "zh",
      }),
    );
  });

  it("选中原文时高亮对应的译文片段", async () => {
    translateMock.mockResolvedValue({
      text: "你好。世界。",
      fromCache: false,
      segments: [
        {
          source: "Hello.",
          target: "你好。",
          sourceStart: 0,
          sourceEnd: 6,
          targetStart: 0,
          targetEnd: 3,
        },
        {
          source: "World.",
          target: "世界。",
          sourceStart: 7,
          sourceEnd: 13,
          targetStart: 3,
          targetEnd: 6,
        },
      ],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());

    const input = screen.getByPlaceholderText(
      "粘贴或输入要翻译的内容…",
    ) as HTMLTextAreaElement;
    await user.type(input, "Hello. World.");
    await user.click(run);
    await screen.findByText("你好。");

    // 选中第一句里的一部分（模拟只选了一个词）
    input.setSelectionRange(2, 5);
    fireEvent.select(input);

    await waitFor(() => {
      expect(document.querySelector('[data-seg="0"]')).toHaveAttribute(
        "data-active",
        "true",
      );
    });
    expect(document.querySelector('[data-src-seg="0"]')).toHaveAttribute(
      "data-active",
      "true",
    );
    expect(document.querySelector('[data-seg="1"]')).not.toHaveAttribute(
      "data-active",
    );
  });

  it("选中译文时反查原文片段", async () => {
    translateMock.mockResolvedValue({
      text: "你好。世界。",
      fromCache: false,
      segments: [
        {
          source: "Hello.",
          target: "你好。",
          sourceStart: 0,
          sourceEnd: 6,
          targetStart: 0,
          targetEnd: 3,
        },
        {
          source: "World.",
          target: "世界。",
          sourceStart: 7,
          sourceEnd: 13,
          targetStart: 3,
          targetEnd: 6,
        },
      ],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "Hello. World.",
    );
    await user.click(run);
    await screen.findByText("你好。");

    const seg = document.querySelector('[data-seg="1"]') as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(seg);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    fireEvent.mouseUp(seg.parentElement as HTMLElement);

    await waitFor(() => {
      expect(document.querySelector('[data-src-seg="1"]')).toHaveAttribute(
        "data-active",
        "true",
      );
    });
  });

  it("编辑原文后清除联动高亮", async () => {
    translateMock.mockResolvedValue({
      text: "你好。世界。",
      fromCache: false,
      segments: [
        {
          source: "Hello.",
          target: "你好。",
          sourceStart: 0,
          sourceEnd: 6,
          targetStart: 0,
          targetEnd: 3,
        },
        {
          source: "World.",
          target: "世界。",
          sourceStart: 7,
          sourceEnd: 13,
          targetStart: 3,
          targetEnd: 6,
        },
      ],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    const input = screen.getByPlaceholderText(
      "粘贴或输入要翻译的内容…",
    ) as HTMLTextAreaElement;
    await user.type(input, "Hello. World.");
    await user.click(run);
    await screen.findByText("你好。");

    input.setSelectionRange(2, 5);
    fireEvent.select(input);
    await waitFor(() => {
      expect(document.querySelector('[data-active="true"]')).not.toBeNull();
    });

    // 改动原文后，旧对齐立即失效
    await user.type(input, "!");
    await waitFor(() => {
      expect(document.querySelector('[data-active="true"]')).toBeNull();
    });
    expect(document.querySelector('[data-seg="0"]')).toBeNull();
  });

  it("重新翻译后旧高亮不残留", async () => {
    translateMock.mockResolvedValue({
      text: "你好。世界。",
      fromCache: false,
      segments: [
        {
          source: "Hello.",
          target: "你好。",
          sourceStart: 0,
          sourceEnd: 6,
          targetStart: 0,
          targetEnd: 3,
        },
      ],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    const input = screen.getByPlaceholderText(
      "粘贴或输入要翻译的内容…",
    ) as HTMLTextAreaElement;
    await user.type(input, "Hello.");
    await user.click(run);
    await screen.findByText("你好。");

    input.setSelectionRange(0, 5);
    fireEvent.select(input);
    await waitFor(() => {
      expect(document.querySelector('[data-active="true"]')).not.toBeNull();
    });

    // 第二次结果没有对齐信息，旧高亮必须消失
    translateMock.mockResolvedValue({
      text: "新译文。",
      fromCache: false,
      segments: [],
    });
    await user.click(screen.getByRole("button", { name: "重新翻译" }));
    await screen.findByText("新译文。");

    expect(document.querySelector('[data-active="true"]')).toBeNull();
    expect(document.querySelector('[data-seg="0"]')).toBeNull();
  });

  it("只点击不产生选区时取消高亮", async () => {
    translateMock.mockResolvedValue({
      text: "你好。",
      fromCache: false,
      segments: [
        {
          source: "Hello.",
          target: "你好。",
          sourceStart: 0,
          sourceEnd: 6,
          targetStart: 0,
          targetEnd: 3,
        },
      ],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    const input = screen.getByPlaceholderText(
      "粘贴或输入要翻译的内容…",
    ) as HTMLTextAreaElement;
    await user.type(input, "Hello.");
    await user.click(run);
    await screen.findByText("你好。");

    input.setSelectionRange(1, 4);
    fireEvent.select(input);
    await waitFor(() => {
      expect(document.querySelector('[data-active="true"]')).not.toBeNull();
    });

    // 光标收拢 = 只点击，不高亮
    input.setSelectionRange(2, 2);
    fireEvent.select(input);
    await waitFor(() => {
      expect(document.querySelector('[data-active="true"]')).toBeNull();
    });
  });

  it("命中缓存时提示「来自缓存」，且随后自动消失", async () => {
    translateMock.mockResolvedValue({ text: "你好，世界", fromCache: true, segments: [] });

    const user = userEvent.setup();
    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello world",
    );
    await user.click(run);

    // 提示出现
    expect(await screen.findByText("来自缓存")).toBeInTheDocument();
    // 用完即走，不常驻标题栏
    await waitFor(() => expect(screen.queryByText("来自缓存")).toBeNull(), {
      timeout: 3000,
    });
  });

  it("提示会随下次翻译更新（不残留上一次的）", async () => {
    translateMock.mockResolvedValue({ text: "第一版", fromCache: true, segments: [] });

    const user = userEvent.setup();
    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello",
    );
    await user.click(run);
    expect(await screen.findByText("来自缓存")).toBeInTheDocument();

    // 第二次不命中：提示要消失，不能挂着上一次的
    translateMock.mockResolvedValue({ text: "第二版", fromCache: false, segments: [] });
    await user.click(screen.getByRole("button", { name: "重新翻译" }));
    await waitFor(() => {
      expect(screen.queryByText("来自缓存")).toBeNull();
    });
  });

  it("「重新翻译」会带上 skipCache=true", async () => {
    translateMock.mockResolvedValue({ text: "你好，世界", fromCache: false, segments: [] });

    const user = userEvent.setup();
    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello world",
    );
    await user.click(run);
    await screen.findByText("你好，世界");

    translateMock.mockClear();
    await user.click(screen.getByRole("button", { name: "重新翻译" }));

    // 关键：必须显式跳过缓存，否则点了跟没点一样
    expect(translateMock).toHaveBeenCalledWith(
      expect.objectContaining({ skipCache: true }),
    );
  });

  it("空输入不会发请求", async () => {
    const user = userEvent.setup();
    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());

    await user.click(run);

    expect(translateMock).not.toHaveBeenCalled();
    expect(screen.getByText("请输入要翻译的内容")).toBeInTheDocument();
  });

  it("翻译页不过滤模型：翻译专用模型也必须能选", async () => {
    // **翻译页与对话页的过滤策略故意不同。**
    //
    // 对话页要过滤掉 `chatCapable === false` 的模型（translategemma 这类
    // 单轮翻译器会把提问本身翻掉）。但翻译页恰恰**只该用这些模型**——
    // 把 Hy-MT2 / translategemma 从翻译页过滤掉，等于这个工具没法用。
    //
    // 这条测试锁住这一点：即使 chatCapable 为 false，翻译页也要列出来。
    // 变异验证：给 Translate 加上 `filter(m => m.chatCapable)` → 本条失败。
    vi.mocked(ipc.listLocalModels).mockResolvedValue([
      {
        id: "translategemma-4b.gguf",
        path: "C:/models/translategemma-4b.gguf",
        sizeMb: 3800,
        ctxSize: 4096,
        trainedCtx: 131072,
        supportsThinking: false,
        thinking: "off",
        // 关键：对话页不能用
        chatCapable: false,
        family: "TranslateGemma",
        unsupportedReason: null,
        chatAuto: false,
        chatOverridden: false,
      },
      {
        id: "Hy-MT2-7B.gguf",
        path: "C:/models/Hy-MT2-7B.gguf",
        sizeMb: 4600,
        ctxSize: 4096,
        trainedCtx: 32768,
        supportsThinking: false,
        thinking: "off",
        chatCapable: true,
        family: "Hy-MT2",
        unsupportedReason: null,
        chatAuto: true,
        chatOverridden: false,
      },
    ]);

    render(<Translate />);

    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());

    // 默认选中的是第一个（按 id 排序后），说明翻译专用模型也在列表里
    // 且可被选中——不是被过滤掉了
    expect(screen.getByTitle(/translategemma-4b/)).toBeInTheDocument();
  });

  it("质检提示里的「重新翻译」必须跳过缓存", async () => {
    // ── 真实用户踩到的问题 ────────────────────────────────────
    //
    // 质检说「译文与原文相同」时点提示里的「重新翻译」，结果还是同一份
    // 译文——因为它走的是普通 handleRun，默认读缓存。重试必须显式跳过缓存。
    let qualityCb: ((r: ipc.QualityReport) => void) | null = null;
    vi.mocked(ipc.onQualityReport).mockImplementation(async (cb) => {
      qualityCb = cb;
      return () => {};
    });
    translateMock.mockResolvedValue({
      text: "hello",
      fromCache: true,
      segments: [],
    });

    const user = userEvent.setup();
    render(<Translate />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello",
    );
    await user.click(run);
    await screen.findByText("来自缓存");

    await waitFor(() => expect(qualityCb).not.toBeNull());
    act(() => {
      qualityCb?.({
        requestId: "req-1",
        segment: "hello",
        found: "译文与原文相同",
        codes: ["untranslated"],
        fixed: false,
      });
    });

    // 标题栏那个「重新翻译」带 title，提示条里的没有；这里点提示条里的
    const retry = screen
      .getAllByRole("button", { name: "重新翻译" })
      .find((b) => !b.getAttribute("title"));
    expect(retry).toBeTruthy();
    await user.click(retry!);

    await waitFor(() => {
      expect(translateMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ skipCache: true }),
      );
    });
  });

  it("在对话中调整默认发译文，也可以选择发原文", async () => {
    translateMock.mockResolvedValue({
      text: "你好",
      fromCache: false,
      segments: [],
    });
    const onSend = vi.fn();

    const user = userEvent.setup();
    render(<Translate onSendToChat={onSend} />);
    const run = await screen.findByRole("button", { name: "开始翻译" });
    await waitFor(() => expect(run).toBeEnabled());
    await user.type(
      screen.getByPlaceholderText("粘贴或输入要翻译的内容…"),
      "hello",
    );
    await user.click(run);
    await screen.findByText("你好");

    // 主按钮保持原行为：发译文
    await user.click(screen.getByRole("button", { name: "在对话中调整" }));
    expect(onSend).toHaveBeenLastCalledWith("你好");

    // 右侧小菜单可以改成发原文
    await user.click(
      screen.getByRole("button", { name: "选择要发送的内容" }),
    );
    await user.click(screen.getByText("发送原文"));
    expect(onSend).toHaveBeenLastCalledWith("hello");
  });
});
