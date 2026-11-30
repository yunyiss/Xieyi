import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as ipc from "../lib/ipc";
import { ModelDrawer } from "./ModelDrawer";

/** 原生拖放回调：测试里手动推 drop 事件，模拟把文件/目录拖进窗口。 */
const dragDrop = vi.hoisted(() => ({
  cb: null as ((e: { payload: { type: string; paths: string[] } }) => void) | null,
}));

vi.mock("@tauri-apps/api/webview", () => ({
  getCurrentWebview: () => ({
    onDragDropEvent: async (
      cb: (e: { payload: { type: string; paths: string[] } }) => void,
    ) => {
      dragDrop.cb = cb;
      return () => {
        dragDrop.cb = null;
      };
    },
  }),
}));

/**
 * 设置抽屉组件测试。
 *
 * 这是本项目首次给 `ModelDrawer.tsx` 补测试 —— 它 912 行、
 * 负责读写用户配置，此前零测试（技术债 #8）。
 *
 * 为什么这里风险高：它改的是落盘的 `config.json`。
 * 逻辑写错不会崩溃，而是**静默写坏用户数据** ——
 * 比如 TTL 填 0 变成「永不卸载」、上下文设成越界值。
 */

/**
 * 文件对话框走系统插件，测试里换成可控的桩。
 */
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(async () => null),
}));

vi.mock("../lib/ipc", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/ipc")>();
  return {
    ...actual,
    getRuntimeStatus: vi.fn(async () => ({
      installed: true,
      version: "b11714",
      backend: "manual",
      serverPath: "D:/llama/llama-server.exe",
      modelsDir: "D:/models",
      partialBytes: 0,
    })),
    getSettings: vi.fn(async () => ({
      ttlSecs: 120,
      gpuLayers: 1001,
      pinned: [],
      modelsDir: "D:/models",
      partialBytes: 0,
      running: true,
      port: 8080,
      preload: false,
      preloadModel: null,
    })),
    listLocalModels: vi.fn(async () => [
      {
        id: "Hy-MT2-1.8B-Q8_0",
        path: "D:/models/Hy-MT2-1.8B-Q8_0.gguf",
        size: 1_908_528_192,
        contextSize: 4096,
        thinking: "off",
        family: "Hy-MT2",
        style: "chinese-official",
        chatCapable: true,
        chatOverride: null,
      },
    ]),
    listRouterModels: vi.fn(async () => []),
    getGlossary: vi.fn(async () => []),
    setGlossary: vi.fn(async () => {}),
    setTtl: vi.fn(async () => {}),
    setGpuLayers: vi.fn(async () => {}),
    setPreload: vi.fn(async () => {}),
    setPreloadModel: vi.fn(async () => {}),
    setCloseBehavior: vi.fn(async () => {}),
    setModelsDir: vi.fn(async () => "D:/models"),
    setPinned: vi.fn(async () => []),
    setModelParams: vi.fn(async () => ({
      ctx: 4096,
      thinking: "off" as const,
    })),
    setModelChatCapable: vi.fn(async () => {}),
    setManualRuntime: vi.fn(async () => ({})),
    resolveServerPath: vi.fn(async (path: string) => path),
    discoverRuntimes: vi.fn(async () => []),
    getEngineVersionSettings: vi.fn(async () => ({
      channel: "stable",
      stable: "b12858",
      legacy: "b11714",
      manual: null,
    })),
    setEngineVersion: vi.fn(async () => {}),
    probeVram: vi.fn(async () => null),
    // 「通用」页的硬件状态：不依赖真实硬件，给固定值
    probeTotalVram: vi.fn(async () => 8192),
    probeRam: vi.fn(async () => ({ totalMb: 16384, availableMb: 4096 })),
    openModelsDir: vi.fn(async () => "D:/models"),
    restartService: vi.fn(async () => ({
      running: true,
      port: 8080,
      loaded: [],
      modelsDir: "D:/models",
      partialBytes: 0,
    })),
    abort: vi.fn(async () => {}),
    getCacheStatus: vi.fn(async () => ({
      entries: 5,
      bytes: 1024,
      persistent: true,
    })),
    clearTranslateCache: vi.fn(async () => 5),
    openDataSubdir: vi.fn(async () => ""),
    openEngineDir: vi.fn(async () => ""),
    // 设置里的「下载引擎」与「下载源」
    installRuntime: vi.fn(async () => ({
      installed: true,
      version: "b11714",
      backend: "vulkan",
      serverPath: "D:/runtime/llama-server.exe",
      modelsDir: "D:/models",
      partialBytes: 0,
    })),
    onRuntimeProgress: vi.fn(async () => () => {}),
    getDownloadSourceConfig: vi.fn(async (kind: "engine" | "model") => ({
      kind,
      preferred: null,
      customMirror: null,
    })),
    setDownloadSourceConfig: vi.fn(async () => {}),
    getAppInfo: vi.fn(async () => ({
      os: "windows",
      arch: "x86_64",
      version: "0.1.0",
      dataDir: "C:/data",
      modelsDir: "D:/models",
      partialBytes: 0,
      runtimeVersion: "b11714",
    })),
    syncWindowTheme: vi.fn(async () => {}),
    // 推荐模型下载（`PresetModels` 子组件会调）
    listPresets: vi.fn(async () => []),
    downloadPreset: vi.fn(async () => "D:/models/x.gguf"),
    cancelDownload: vi.fn(async () => {}),
    deletePresetPartial: vi.fn(async () => 0),
    onPresetProgress: vi.fn(async () => () => {}),
  };
});

function renderDrawer(props: Partial<Parameters<typeof ModelDrawer>[0]> = {}) {
  return render(
    <ModelDrawer
      open
      onClose={() => {}}
      onChanged={() => {}}
      {...props}
    />,
  );
}

/**
 * 切到「引擎」页。
 *
 * 2026-11-17 把设置抽屉拆成四页后，引擎下载、层数、存储位置都从
 * 默认的「通用」页挪到了这里。凡是测这些区块的用例都要先切页。
 */
async function openEngineTab() {
  await userEvent.click(await screen.findByRole("tab", { name: "引擎" }));
}

describe("ModelDrawer · 设置读写", () => {
  beforeEach(async () => {
    // **`clearAllMocks` 不会重置 `mockImplementation`。**
    //
    // 这条踩过一次：某条用例把 `getRuntimeStatus` 改成"永不 resolve"
    // 来模拟加载中，之后所有用例都拿不到引擎状态，连带三条测试失败。
    // 所以这里显式恢复本文件依赖的默认实现。
    vi.clearAllMocks();
    vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
      installed: true,
      version: "b11714",
      backend: "vulkan",
      serverPath: "D:/runtime/llama-server.exe",
      modelsDir: "D:/models",
      partialBytes: 0,
    });

    // 有的用例会临时改成多个模型 / 开启预加载，跑完必须恢复默认，
    // 否则后续用例会继承这些实现（clearAllMocks 不会重置实现）。
    vi.mocked(ipc.getSettings).mockResolvedValue({
      ttlSecs: 120,
      gpuLayers: 1001,
      pinned: [],
      modelsDir: "D:/models",
      running: true,
      port: 8080,
      preload: false,
      preloadModel: null,
    } as never);
    vi.mocked(ipc.listLocalModels).mockResolvedValue([
      {
        id: "Hy-MT2-1.8B-Q8_0",
        path: "D:/models/Hy-MT2-1.8B-Q8_0.gguf",
        size: 1_908_528_192,
        contextSize: 4096,
        thinking: "off",
        family: "Hy-MT2",
        style: "chinese-official",
        chatCapable: true,
        chatOverride: null,
      },
    ] as never);

    // 版本来源是纯本地配置：每条用例从「稳定版」开始
    vi.mocked(ipc.getEngineVersionSettings).mockResolvedValue({
      channel: "stable",
      stable: "b12858",
      legacy: "b11714",
      manual: null,
    });
    vi.mocked(ipc.setEngineVersion).mockResolvedValue(undefined);
  });

  it("打开时读取设置，并把 TTL 档位显示出来", async () => {
    renderDrawer();
    await openEngineTab();
    await waitFor(() => {
      expect(ipc.getSettings).toHaveBeenCalled();
    });
    // mock 里 ttlSecs = 120 → 对应「空闲 2 分钟释放」这一档。
    // 断言文案而不是数字：档位文案改了不该让测试假失败。
    await waitFor(() => {
      expect(screen.getByText(/空闲 2 分钟释放/)).toBeInTheDocument();
    });
  });

  /**
   * 「不再询问」固定下来的选择必须能在这里改回去。
   * 否则用户点错一次，之后每次关窗都只能按那个行为走。
   */
  it("设置里可以修改关闭窗口的行为", async () => {
    renderDrawer();

    const trigger = await screen.findByTitle("点窗口关闭按钮时的行为");
    await userEvent.click(trigger);
    await userEvent.click(screen.getByText("后台运行（托盘）"));

    await waitFor(() =>
      expect(ipc.setCloseBehavior).toHaveBeenCalledWith("tray"),
    );
  });

  /**
   * 引擎版本来源：默认稳定版，可回退到旧稳定版。
   * 切换只写配置，不自动重装（下载几十 MB 不该由下拉偷偷触发）。
   */
  it("设置里可以切换引擎版本来源，但不会自动下载", async () => {
    renderDrawer();
    await openEngineTab();

    const trigger = await screen.findByTitle("下载引擎时使用的版本来源");
    await userEvent.click(trigger);
    await userEvent.click(screen.getByText("旧稳定版 b11714"));

    await waitFor(() =>
      expect(ipc.setEngineVersion).toHaveBeenCalledWith("legacy"),
    );
    expect(ipc.installRuntime).not.toHaveBeenCalled();
  });

  /** 手动档：填构建号并保存，参数原样交给后端校验。 */
  it("手动指定构建号会保存到后端", async () => {
    let state = {
      channel: "stable" as "stable" | "legacy" | "latest" | "manual",
      stable: "b12858",
      legacy: "b11714",
      manual: null as string | null,
    };
    vi.mocked(ipc.getEngineVersionSettings).mockImplementation(async () => state);
    vi.mocked(ipc.setEngineVersion).mockImplementation(async (channel, manual) => {
      state = { ...state, channel, manual: manual ?? state.manual };
    });

    renderDrawer();
    await openEngineTab();

    const trigger = await screen.findByTitle("下载引擎时使用的版本来源");
    await userEvent.click(trigger);
    await userEvent.click(screen.getByText("手动指定构建号"));

    const input = await screen.findByLabelText("手动版本号");
    await userEvent.type(input, "b11714");
    await userEvent.click(screen.getByText("保存"));

    await waitFor(() =>
      expect(ipc.setEngineVersion).toHaveBeenCalledWith("manual", "b11714"),
    );
  });

  /**
   * 配置里存着**已下线**的档位时，不能显示成占位符「—」。
   *
   * 早先有「60 秒」这一档，后来去掉了。老用户升级后配置里仍是 60，
   * 若直接丢给选项表就找不到匹配项，界面显示「—」，用户会以为设置坏了。
   * 也不能悄悄改成默认值——那是无声改写用户配置。
   *
   * 变异验证：把  的兜底分支删掉（直接返回 ），
   * 本测试失败。
   */
  it("已下线的 TTL 档位仍按原值显示，不变成占位符", async () => {
    vi.mocked(ipc.getSettings).mockResolvedValue({
      ttlSecs: 60, // 已从选项表移除
      gpuLayers: 1001,
      pinned: [],
      modelsDir: "D:/models",
      running: true,
      port: 8080,
      preload: false,
      preloadModel: null,
    });

    renderDrawer();
    await openEngineTab();

    expect(
      await screen.findByText(/空闲 60 秒释放/),
    ).toBeInTheDocument();
  });

  /**
   * 引擎没在跑时**不能**去问路由模型。
   *
   * `listRouterModels` 内部走 `ensure()`，会把引擎拉起来。设置抽屉的
   * 2.5 秒轮询原来无条件调它，于是"打开设置"等于"启动推理引擎"——
   * 既慢（首次数百毫秒）又违背「不常驻」的定位。
   *
   * 变异验证：把 `if (s.running)` 守卫去掉，本测试失败。
   */
  it("引擎没在跑时不去问路由模型，避免打开设置就拉起引擎", async () => {
    vi.mocked(ipc.getSettings).mockResolvedValue({
      ttlSecs: 300,
      gpuLayers: 1001,
      pinned: [],
      modelsDir: "D:/models",
      running: false,
      port: 0,
      preload: false,
      preloadModel: null,
    } as never);

    renderDrawer();

    await waitFor(() => {
      expect(ipc.getSettings).toHaveBeenCalled();
    });
    expect(ipc.listRouterModels).not.toHaveBeenCalled();
  });

  /**
   * 切走再切回「通用」不能重新探测硬件。
   *
   * 之前 `HardwareStatus` 自己发探测请求，而页签内容是条件渲染的——
   * 每次切回都会卸载重建，界面先闪一下「检测中…」。
   * 现在数据放在长期挂载的 `ModelDrawer` 里，视图只负责显示。
   *
   * 变异验证：把硬件探测移回 `HardwareStatus` 的 `useEffect`，本测试失败。
   */
  it("切走再切回「通用」不会重新探测硬件", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await waitFor(() => expect(ipc.probeTotalVram).toHaveBeenCalledTimes(1));

    await user.click(screen.getByRole("tab", { name: "引擎" }));
    await user.click(screen.getByRole("tab", { name: "通用" }));

    // 数值立即在（父级状态还在），且没有再探测一次
    expect(await screen.findByText("8.0 GB · 可用未知")).toBeInTheDocument();
    // 内存条的数据也还在，说明不是重新挂载后现拉的
    expect(screen.getByText("16.0 GB · 可用 4.0 GB")).toBeInTheDocument();
    expect(ipc.probeTotalVram).toHaveBeenCalledTimes(1);
  });

  /**
   * 「启动时预加载」默认关闭；勾选后写配置，并提示下次启动生效。
   *
   * 变异验证：把 onChange 改成空实现，本测试失败。
   */
  it("可以开启启动预加载，并提示下次启动生效", async () => {
    const user = userEvent.setup();
    renderDrawer();
    await openEngineTab();

    const sw = await screen.findByRole("switch", {
      name: /启动时预加载模型/,
    });
    expect(sw).toHaveAttribute("aria-checked", "false");

    await user.click(sw);

    await waitFor(() => {
      expect(ipc.setPreload).toHaveBeenCalledWith(true);
    });
    expect(sw).toHaveAttribute("aria-checked", "true");
  });

  /**
   * 多个模型时，用户可以指定预加载哪一个。
   *
   * 变异验证：把下拉的 onChange 去掉，本测试失败。
   */
  it("多个模型时可选择预加载哪个", async () => {
    vi.mocked(ipc.listLocalModels).mockResolvedValue([
      { id: "A-model" },
      { id: "B-model" },
    ] as never);
    vi.mocked(ipc.getSettings).mockResolvedValue({
      ttlSecs: 300,
      gpuLayers: 1001,
      pinned: [],
      modelsDir: "D:/models",
      running: true,
      port: 8080,
      preload: true,
      preloadModel: null,
    } as never);

    const user = userEvent.setup();
    renderDrawer();
    await openEngineTab();

    // 没显式选过时，默认显示第一个模型
    const trigger = await screen.findByRole("button", { name: "A-model" });
    await user.click(trigger);
    await user.click(await screen.findByRole("option", { name: "B-model" }));

    await waitFor(() => {
      expect(ipc.setPreloadModel).toHaveBeenCalledWith("B-model");
    });
  });

  it("设置里提供「下载引擎」入口，并能触发下载", async () => {
    // 这条锁住一个真实缺口：下载引擎**只在首启引导层有**，
    // 设置里一直是「选择文件」+「扫描已安装」两个按钮。
    // 用户删了引擎、或引导时选了「稍后配置」，就再也找不到下载入口，
    // 只能自己去 GitHub 翻文件——而 GitHub 在国内时通时不通。
    //
    // 默认 mock 里引擎是已装的，所以这里要走两步（先变确认态）。
    //
    // 变异验证：把 downloadEngine 那个按钮删掉 → 本条失败。
    renderDrawer();
    await openEngineTab();

    await userEvent.click(
      await screen.findByRole("button", { name: /重新下载/ }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /确认重装/ }),
    );

    await waitFor(() => {
      expect(ipc.installRuntime).toHaveBeenCalled();
    });
    // **必须带 force=true**，否则后端那道「已装过就别再下」的闸门会
    // 直接拒绝，这个按钮就变成永远失败的摆设。
    expect(ipc.installRuntime).toHaveBeenCalledWith("vulkan", true);
  });

  /**
   * 「选择安装目录」不该要求用户精确点到 llama-server.exe：
   * 选目录后由后端往下找，找到的路径再交给已有的自检流程。
   */
  it("「选择安装目录」交给后端自动定位 llama-server", async () => {
    vi.mocked(openDialog).mockResolvedValueOnce("D:/llama");
    vi.mocked(ipc.resolveServerPath).mockResolvedValueOnce(
      "D:/llama/llama-b12858-bin-win-vulkan-x64/llama-server.exe",
    );

    renderDrawer();
    await openEngineTab();

    await userEvent.click(
      await screen.findByRole("button", { name: "选择引擎" }),
    );
    await userEvent.click(screen.getByText("选择安装目录（自动定位）"));

    await waitFor(() =>
      expect(ipc.resolveServerPath).toHaveBeenCalledWith("D:/llama"),
    );
    await waitFor(() =>
      expect(ipc.setManualRuntime).toHaveBeenCalledWith(
        "D:/llama/llama-b12858-bin-win-vulkan-x64/llama-server.exe",
      ),
    );
  });

  /** 拖拽与「选目录」走同一条解析链路：文件原样、目录自动定位。 */
  it("把引擎目录拖进窗口即可切换", async () => {
    vi.mocked(ipc.resolveServerPath).mockResolvedValueOnce(
      "D:/llama/llama-server.exe",
    );

    renderDrawer();
    await openEngineTab();
    await waitFor(() => expect(dragDrop.cb).not.toBeNull());

    await act(async () => {
      dragDrop.cb?.({ payload: { type: "drop", paths: ["D:/llama"] } });
    });

    await waitFor(() =>
      expect(ipc.resolveServerPath).toHaveBeenCalledWith("D:/llama"),
    );
    await waitFor(() =>
      expect(ipc.setManualRuntime).toHaveBeenCalledWith(
        "D:/llama/llama-server.exe",
      ),
    );
  });

  /**
   * 引擎状态还没读到时，**不能先画出结论**。
   *
   * 用户实测：首次打开设置，引擎区先是一块深色主按钮（「下载引擎」），
   * 几十毫秒后才变成浅色的「重新下载」。虽然快到肉眼看不清，但深色块
   * 闪一下是能感觉到的。
   *
   * 根子不是配色，是**在知道答案之前就画了答案**：`runtime` 还是 null，
   * `installed` 被当成 false。只把深色改成浅色是治标——深浅仍会变。
   *
   * 这条测试卡在第一帧：`getRuntimeStatus` 永不 resolve，此时界面上
   * 既不该出现「下载引擎」（错的结论），也不该出现「重新下载」（对的
   * 结论但还不知道），只该是一句「正在读取…」。
   *
   * 变异验证：把 `runtimeLoaded ? … : 占位` 的守卫去掉，直接按
   * `runtime?.installed` 渲染，本测试失败。
   */
  it("引擎状态未就绪时不渲染下载或重下按钮", async () => {
    vi.mocked(ipc.getRuntimeStatus).mockImplementation(
      () => new Promise(() => {}), // 永不返回，模拟"数据还在路上"
    );

    renderDrawer();
    await openEngineTab();

    // 引擎区块在「引擎」页；此时状态还没到，只该显示「正在读取…」
    expect(await screen.findByText(/正在读取/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /下载引擎/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /重新下载/ })).toBeNull();
  });

  /**
   * 已装过引擎时，「重新下载」需要**两步确认**——但不是系统弹窗。
   *
   * 用户实测：装好之后点它会一声不响重下 31 MB，连点几次白下上百 MB。
   * 第一版用系统确认框（`plugin-dialog` 的 `ask`），被否掉了：
   * 系统弹窗由 OS 绘制，与整套自绘 UI 不搭，而且是模态的、会打断操作。
   *
   * 现在改成按钮自身两步：第一次点变成「确认重装？31 MB」，再点才真下。
   *
   * 变异验证：把 `if (runtime?.installed && !confirmReinstall)` 那段
   * 整块删掉，本测试失败（第一下就直接调后端了）。
   */
  it("已装引擎时第一下只变文字，不发起下载", async () => {
    renderDrawer(); // 默认 mock 里 installed = true
    await openEngineTab();

    await userEvent.click(
      await screen.findByRole("button", { name: /重新下载/ }),
    );

    // 第一下：按钮变成待确认态，且**没有**调后端
    expect(
      await screen.findByRole("button", { name: /确认重装/ }),
    ).toBeInTheDocument();
    expect(ipc.installRuntime).not.toHaveBeenCalled();
  });

  /** 第二下才真正开始下载。 */
  it("再点一次「确认重装」才真正下载", async () => {
    renderDrawer();
    await openEngineTab();

    await userEvent.click(
      await screen.findByRole("button", { name: /重新下载/ }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: /确认重装/ }),
    );

    await waitFor(() => {
      expect(ipc.installRuntime).toHaveBeenCalledWith("vulkan", true);
    });
  });

  /**
   * 未装引擎时**不用**确认——首下意图明确，多一步只是碍事。
   *
   * 变异验证：把确认条件里的 `runtime?.installed` 去掉（无条件确认），
   * 本测试失败。
   */
  it("未装引擎时点一下就直接下载", async () => {
    vi.mocked(ipc.getRuntimeStatus).mockResolvedValue({
      installed: false,
      version: null,
      backend: null,
      serverPath: null,
      modelsDir: "D:/models",
      partialBytes: 0,
    });

    renderDrawer();
    await openEngineTab();

    await userEvent.click(
      await screen.findByRole("button", { name: /下载引擎/ }),
    );

    await waitFor(() => {
      expect(ipc.installRuntime).toHaveBeenCalledTimes(1);
    });
  });

  /**
   * 待确认态**不能让按钮变宽**。
   *
   * 用户反馈的视觉问题："确认重装？31 MB" 比 "重新下载" 长，按钮一变宽
   * 就把旁边那个「扫描本机」挤到第二行，整块跳了一下。
   *
   * 修法不是调宽度，而是让两段文案**字数相同**（都是 4 个汉字），
   * 体积信息挪到下面那行说明里——位置和高度都不动。
   *
   * 这条测试直接量字宽：两段文案的字符数必须相等。
   *
   * 变异验证：把文案改回含 "31 MB" 的长版本，本测试失败。
   */
  it("待确认的按钮文案与「重新下载」等长，不会撑宽布局", async () => {
    renderDrawer();
    await openEngineTab();

    const before = await screen.findByRole("button", { name: /重新下载/ });
    const widthBefore = before.textContent?.length ?? 0;

    await userEvent.click(before);
    const after = await screen.findByRole("button", { name: /确认重装/ });

    expect(after.textContent?.length).toBe(widthBefore);
  });

  /**
   * 报错必须做成**浮条**，不能插在滚动内容里。
   *
   * 用户实测：解压失败时，错误原本渲染在内容末尾，面板滚到别处就看不见了
   * （「解压失败: i/o error」就是这么被错过的）。而且它出现/消失时还会把
   * 下面的元素推来推去。
   *
   * 判据：报错节点要 `position: absolute`——脱离文档流，不受滚动影响。
   *
   * 变异验证：改回在内容流里渲染 `<p>`，本测试失败。
   */
  it("报错以浮条呈现（绝对定位，不随滚动）", async () => {
    vi.mocked(ipc.installRuntime).mockRejectedValue("解压失败: i/o error");

    renderDrawer();
    await openEngineTab();
    await userEvent.click(
      await screen.findByRole("button", { name: /重新下载/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: /确认重装/ }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/解压失败/);

    // 承载它的外层必须是绝对定位
    const floating = alert.parentElement as HTMLElement;
    expect(floating.className).toMatch(/\babsolute\b/);
  });

  /** 浮条能手动关掉。 */
  it("报错浮条可以关闭", async () => {
    vi.mocked(ipc.installRuntime).mockRejectedValue("磁盘空间不足");

    renderDrawer();
    await openEngineTab();
    await userEvent.click(
      await screen.findByRole("button", { name: /重新下载/ }),
    );
    await userEvent.click(screen.getByRole("button", { name: /确认重装/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/磁盘空间不足/);

    await userEvent.click(screen.getByRole("button", { name: "关闭提示" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("下载源是独立页签，引擎与模型各一份可分别配置", async () => {
    // 下载源是**横切关注点**：同时管引擎（GitHub）与模型（魔搭/HF），
    // 所以单独一页，不塞进「通用」或「模型与术语」。
    //
    // 早先两页各放一份，用户反馈说"放一起更贴切"——现在集中在一页里，
    // 两类各自带偏好选择，互不干扰（后端配置键也分开存）。
    renderDrawer();

    // 「通用」页不该出现下载源
    expect(screen.queryByText(/从 GitHub 下载/)).toBeNull();

    // 切到「下载源」页签
    await userEvent.click(screen.getByText("下载源"));

    // 两类都在，且标题与说明能让人分清哪块管什么。
    //
    // 早先两块都叫「下载源」，用户根本分不清。现在标题按用途命名，
    // 并各带一行"引擎下载源 / 模型下载源"的副标题。
    await waitFor(() => {
      expect(screen.getByText(/从 GitHub 下载/)).toBeInTheDocument();
    });
    expect(screen.getByText(/优先从魔搭下载/)).toBeInTheDocument();
    // 副标题区分用途
    expect(screen.getByText("引擎下载源")).toBeInTheDocument();
    expect(screen.getByText("模型下载源")).toBeInTheDocument();
  });

  it("模型页也能手选源——海外用户可能访问不了魔搭", async () => {
    // 默认首选魔搭（国内快），但海外用户可能连不上。
    // 留一个手选 HuggingFace 的出口，比让人卡住强。
    renderDrawer();
    await userEvent.click(screen.getByText("下载源"));

    await waitFor(() => {
      expect(ipc.getDownloadSourceConfig).toHaveBeenCalledWith("model");
    });
    // 引擎那份也要读
    expect(ipc.getDownloadSourceConfig).toHaveBeenCalledWith("engine");
  });

  it("关闭状态不渲染内容", async () => {
    renderDrawer({ open: false });
    // 抽屉 unmount 后不应有可交互的设置项
    await waitFor(() => {
      expect(screen.queryByText(/通用/)).toBeNull();
    });
  });

  /**
   * 同一个组件实例从「关闭」切到「打开」不能白屏。
   *
   * 抽屉关闭时会提前 `return null`。如果某个 Hook 写在这个 return 之后，
   * 打开那次渲染的 Hook 数量就和关闭时不一致，React 会抛
   * "Rendered more hooks than during the previous render" —— 用户看到
   * 的就是「点设置白屏」。这条测试锁住「关闭→打开」的真实路径。
   */
  it("从关闭切到打开不会因 Hook 顺序白屏", async () => {
    const { rerender } = render(
      <ModelDrawer open={false} onClose={() => {}} onChanged={() => {}} />,
    );
    rerender(<ModelDrawer open onClose={() => {}} onChanged={() => {}} />);

    expect(await screen.findByText(/通用/)).toBeInTheDocument();
  });

  /**
   * 设置抽屉里「推荐模型」**已有模型时默认收起**。
   *
   * 用户反馈：「设置里的推荐模型下载可以完全折叠收起来不，因为下载完
   * 之后就不需要再下载了，堆一起占空位」。
   *
   * 与引导层的区别：引导层是第一次面对我没有模型，必须直接摊开；
   * 设置抽屉是回过头的用户，多半只想改个参数。没有模型时则相反，
   * 见下一条用例。
   *
   * 变异验证：把 `presetExpanded` 换回 `presetOpen`，本测试失败。
   */
  it("已有模型时推荐区默认收起，点标题才展开", async () => {
    const user = userEvent.setup();
    vi.mocked(ipc.listPresets).mockResolvedValue([
      {
        id: "Hy-MT2-1.8B-Q8_0",
        name: "Hy-MT2 1.8B · 轻量",
        summary: "轻量：4G 显卡或纯 CPU 可用",
        sizeBytes: 1_908_528_192,
        vramHintMb: 4096,
        family: "Hy-MT2",
        downloaded: false,
        path: null,
        partialBytes: 0,
        partialTotal: 0,
      },
    ]);

    renderDrawer();
    await user.click(await screen.findByRole("tab", { name: /模型与术语/ }));

    // 收起状态下：标题在，卡片**不可见**
    //
    // 不能断言 queryByText 为 null——组件是始终挂载、靠 display:none
    // 隐藏的（否则它没法上报"还有几个没下"）。jsdom 里 display:none
    // 不影响文本查询，只能查可见性。
    expect(await screen.findByText(/推荐模型/)).toBeInTheDocument();
    expect(screen.getByText(/Hy-MT2 1.8B · 轻量/)).not.toBeVisible();
    // 且透出还有几个没下
    expect(await screen.findByText(/1 个未下载/)).toBeInTheDocument();

    // 点标题展开
    await user.click(screen.getByRole("button", { name: /推荐模型/ }));
    await waitFor(() => {
      expect(screen.getByText(/Hy-MT2 1.8B · 轻量/)).toBeVisible();
    });
  });

  /**
   * 一个本地模型都没有时，推荐区自动展开。
   *
   * 用户反馈：引导里没下模型，进设置后推荐区是收起的，一般用户不知道
   * 该去哪儿下——折叠状态下只剩一行标题，很容易划过去。
   *
   * 手动收起之后要尊重用户选择，不能每次渲染又自动弹开。
   */
  it("没有本地模型时推荐区自动展开，手动收起后保持收起", async () => {
    const user = userEvent.setup();
    vi.mocked(ipc.listLocalModels).mockResolvedValue([]);
    vi.mocked(ipc.listPresets).mockResolvedValue([
      {
        id: "Hy-MT2-1.8B-Q8_0",
        name: "Hy-MT2 1.8B · 轻量",
        summary: "轻量：4G 显卡或纯 CPU 可用",
        sizeBytes: 1_908_528_192,
        vramHintMb: 4096,
        family: "Hy-MT2",
        downloaded: false,
        path: null,
        partialBytes: 0,
        partialTotal: 0,
      },
    ]);

    renderDrawer();
    await user.click(await screen.findByRole("tab", { name: /模型与术语/ }));

    // 等模型列表读完（空数组）后自动展开
    await waitFor(() => {
      expect(screen.getByText(/Hy-MT2 1.8B · 轻量/)).toBeVisible();
    });
    expect(
      screen.getByRole("button", { name: /推荐模型/ }),
    ).toHaveAttribute("aria-expanded", "true");

    // 手动收起后保持收起
    await user.click(screen.getByRole("button", { name: /推荐模型/ }));
    await waitFor(() => {
      expect(screen.getByText(/Hy-MT2 1.8B · 轻量/)).not.toBeVisible();
    });
    expect(
      screen.getByRole("button", { name: /推荐模型/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });

  it("模型列表在「模型与术语」页显示模型 id", async () => {
    const user = userEvent.setup();
    renderDrawer();

    // 模型列表不在默认的「通用」页，要先切过去
    await user.click(await screen.findByRole("tab", { name: /模型与术语/ }));

    await waitFor(() => {
      expect(screen.getByText(/Hy-MT2-1.8B-Q8_0/)).toBeInTheDocument();
    });
  });

  it("保存术语表会把解析后的条目交给后端", async () => {
    const user = userEvent.setup();
    renderDrawer();

    // 切到「模型与术语」页
    const tab = await screen.findByRole("tab", { name: /模型与术语/ });
    await user.click(tab);

    const box = await screen.findByPlaceholderText(/API=接口/);
    await user.clear(box);
    await user.type(box, "API=接口\nLLM=大语言模型");

    const save = screen.getByRole("button", { name: /保存术语表/ });
    await user.click(save);

    await waitFor(() => {
      expect(ipc.setGlossary).toHaveBeenCalledWith([
        { from: "API", to: "接口" },
        { from: "LLM", to: "大语言模型" },
      ]);
    });
  });

  it("术语表空行被忽略，不会产生空条目", async () => {
    const user = userEvent.setup();
    renderDrawer();

    const tab = await screen.findByRole("tab", { name: /模型与术语/ });
    await user.click(tab);
    const box = await screen.findByPlaceholderText(/API=接口/);
    await user.clear(box);
    // 故意混入：空行、只有左边、只有右边、没有等号的。
    // 这几种都必须被拒绝 —— 写进配置会让术语表出现无从匹配的条目。
    await user.type(box, "A=B\n\n\n=只有右边\n只有左边=\n没有等号\nC=D");

    await user.click(screen.getByRole("button", { name: /保存术语表/ }));

    await waitFor(() => {
      expect(ipc.setGlossary).toHaveBeenCalledWith([
        { from: "A", to: "B" },
        { from: "C", to: "D" },
      ]);
    });
  });

  /**
   * 「一键让位」属于模型操作：它卸载的是驻留模型，不是引擎本身。
   *
   * 用户反馈：为了卸载模型要跑到「引擎」页不合理；模型页又只能一个一个
   * 手动卸。所以按钮应该跟着模型列表走。
   *
   * 变异验证：把按钮留在引擎页 / 不渲染在模型页，本测试失败。
   */
  it("一键让位在模型页，不在引擎页", async () => {
    const user = userEvent.setup();
    renderDrawer();

    await user.click(await screen.findByRole("tab", { name: /模型与术语/ }));
    expect(
      await screen.findByRole("button", { name: /一键让位/ }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "引擎" }));
    expect(screen.queryByRole("button", { name: /一键让位/ })).toBeNull();
  });

  /**
   * 本地模型列表也要用 GGUF 里的 KV 结构给兼容性结论。
   *
   * 这条锁住后端 `kvShape` → 前端 `evaluateFit` 的接线：只修后端解析、
   * 不把字段带到列表里，用户是看不到任何变化的。
   *
   * 变异验证：把 `kvShape: m.kvShape` 删掉，前端退回“权重 × 10%”的
   * 体积估算，KV 从 256 MB 变成 460 MB，结论会从绿色掉到黄色，
   * 本测试失败。
   */
  it("模型列表用 KV 结构给出兼容性结论", async () => {
    vi.mocked(ipc.listLocalModels).mockResolvedValue([
      {
        id: "local-model",
        path: "D:/models/local.gguf",
        sizeMb: 4600,
        ctxSize: 4096,
        trainedCtx: 8192,
        thinking: "off",
        supportsThinking: false,
        chatCapable: true,
        family: "Test",
        unsupportedReason: null,
        chatAuto: true,
        chatOverridden: false,
        kvShape: { layers: 32, kvHeads: 8, keyLen: 128, valueLen: 128 },
      },
    ] as never);
    // 总显存 7100 - 预留 2200 = 可用 4900 MB；
    // 精确 KV 256 MB → 4856，刚好绿色；体积粗估 460 MB → 5060，会变黄。
    vi.mocked(ipc.probeTotalVram).mockResolvedValue(7100);
    vi.mocked(ipc.probeRam).mockResolvedValue({
      totalMb: 16384,
      availableMb: 8192,
    });

    const user = userEvent.setup();
    renderDrawer();
    await user.click(await screen.findByRole("tab", { name: /模型与术语/ }));

    expect(await screen.findByText("可全速")).toBeInTheDocument();
    expect(screen.queryByText("部分内存")).toBeNull();
  });
});
