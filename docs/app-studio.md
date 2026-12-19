# 在 VS Code 里用 App Studio 组织多 Agent 协作

**App Studio** 是[仓库提供的自定义 Agent](../.github/agents/app-studio.agent.md)，在 VS Code 的 Agents 窗口用 Copilot 选择即可。它适合用 HTML、CSS、JavaScript 和浏览器存储做本地交互网页，不包含后端、真实登录或外部 API。原有的 **Dev Delivery** 和订单练习的 **DevDelivery** 可以继续使用。

## 第一次使用

准备 Git、Node.js 22+、npm 和 VS Code 桌面版，登录支持自定义 Agent 和子 Agent 的 GitHub Copilot。

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
npm run setup
```

1. 在 VS Code 点 **Open in Agents**。如果左侧已有 **New Session、Automations、Customizations**，你就在目标窗口。点左上角 **＋ New Session**（Mac：⌘N）。
2. 在输入框上方选择 **This Computer**，点旁边的**当前工作区名称** → **Open Folder…**，选刚克隆的 `devdelivery` 根目录。核对路径后选择 **Trust Folder & Continue**。确认工作区显示 `devdelivery`，使用 **Branch** 和 **Copilot**。
3. 在输入框键入 `/agent`，按 **Tab** 展开角色，选 **App Studio**，按 **Enter**。确认聊天里出现 `Selected agent: App Studio`。**Autopilot** 控制执行模式，不负责选择角色。
4. 发送下面一句需求，按提示批准本次操作：

> 帮我做一个读书清单，可以添加书名、标记已读、筛选未读和删除。空书名不能保存，刷新后保留清单。请用手机和桌面宽度验收，通过后在右侧打开。

**实测范围（macOS，VS Code 1.151.1）：** 已从新克隆的仓库选择 App Studio，看到会话开始执行环境检查。后续委派需要按下方步骤在会话里核对。

## 跟踪一次真实委派

在聊天中查看每次子 Agent 调用的任务与返回结果。界面如果折叠了工具调用，可以展开查看。以读书清单为例：

| 在聊天中找什么 | 核对哪次交接 |
| --- | --- |
| **DD Analyst** → **DD Planner** | “空书名不能保存”是否变成了可执行的检查？刷新后如何验证数据还在？ |
| 两次 **DD Builder** 调用 | 界面和交互各由谁负责？双方约定的按钮、列表选择器是否一致？ |
| **DD Integrator** | 只读核对两份提交的接口，告诉主控能否集成。 |
| 主控调用本地运行器 | 在 390px、1280px 下实际操作页面。若检查失败，找失败步骤和下一轮修复。 |
| **DD Reviewer** 与 **DD Verifier** | 两份独立结论是否指向同一运行编号、轮次和候选版本？ |

从 `start` 的输出找到 `runId`。可以另开终端执行 `node bin/studio.mjs status app-1234abcd`，把编号换成本次实际值。`round` 是轮次，`next` 列出下一步，`checks` 给出检查结果。若出现 `REWORK`，看主控是否把具体失败步骤交还给 Builder，再检查新一轮。`ACCEPTED` 后，应用导出到 `apps/<runId>/`，本机服务启动，主控尝试用本次会话的内置 Browser 打开应用。

本地报告能核实候选与检查结果。要证明发生了多 Agent 协作，还要看到聊天中的实际调用。只看到文字总结时，可以追问：“请列出本次实际调用的子 Agent、各自任务、返回结果和运行编号。缺少委派的步骤请明确说明。” 对照调用记录核实；没有记录的步骤视为未确认。

## 确认显示，继续修改

在同一仓库根目录执行 `node bin/studio.mjs status`。用返回的 `runId` 识别版本。服务只监听本机，连续两小时没有请求页面或资源后自动停止。

| 返回值 | 含义和下一步 |
| --- | --- |
| `running: true` | 服务已启动。打开当前会话右侧的 **Browser**，核对地址与 `url` 是否一致，实际操作页面。内置 Browser 不写编辑器扩展回执，`shown: false` 不能判定它是否显示。 |
| `running: false` | 没有运行中的预览。已有通过验收的版本时，用 `npm run preview` 重开最近一次预览。 |

第二次发送下面的需求，把 `app-1234abcd` 换成实际编号：

> 在 app-1234abcd 的读书清单上增加按书名搜索，保留原功能和数据格式。把新增、筛选、刷新和搜索都测一遍，打开新版预览。

Agent 会在新需求里填入 `"baseRun":"app-1234abcd"`，从已验收的代码开始，沿用仍适用的检查。新版生成独立编号，旧版目录保留。每个仓库同一时间只运行一个预览。浏览器存储与地址和浏览器环境有关，切换端口或客户端时数据可能不互通。

```sh
node bin/studio.mjs status app-1234abcd    # 查看该版本的状态、日志和截图路径
npm run preview -- app-1234abcd           # 切回指定的已验收版本
npm run stop                              # 停止本机预览
```

## 可选的终端用法

- **终端**：先运行 `npm run setup`，再安装并登录 GitHub Copilot CLI。用 `npm run app -- "帮我做一个能添加、完成和删除任务的看板，刷新后保留任务"`，打开输出的本机链接。纯终端没有右侧面板。

**模型用量**：`npm run app` 通过 Copilot CLI 请求模型。它和聊天建应用都会消耗 Copilot 用量，可能按[套餐与计费设置](https://docs.github.com/en/copilot/reference/copilot-billing)产生费用。只想看工作流时，可运行 `node bin/dd.mjs demo orders`，离线练习不请求模型。

**CLI 权限**：本次调用信任当前目录，自动允许读取和运行 `node` 命令。文件编辑工具仅预先获准写入 `scratch/**` 和 `.devdelivery/runs/**`。Node 进程仍以当前用户权限运行，会生成运行记录并导出应用。

## 常见问题

- **没有 App Studio**：核对新会话的工作区是否为包含 [`.github/agents/app-studio.agent.md`](../.github/agents/app-studio.agent.md) 的本地仓库。选择 Copilot，在输入框键入 `/agent` 按 Tab，无需复制到个人目录。

- **看不到子 Agent 调用**：确认已选择 **App Studio**，检查当前会话的委派工具是否可用、组织策略是否允许使用子 Agent。若无法委派，请主控指出缺失的角色和阻塞原因。离线练习只演示本地验收，不能证明真实委派。
- **右侧没显示**：确认 `ACCEPTED` 后运行 `node bin/studio.mjs status`，将返回的网址粘贴到当前会话的 **Browser**。

- **浏览器或依赖缺失**：运行 `npm run studio:check`，按提示重新执行 `npm run setup`。非标准安装位置可用环境变量 `APP_STUDIO_BROWSER` 指向浏览器可执行文件。
- **新会话看不到依赖或上一次应用**：检查会话是否创建了另一个 worktree。安装的依赖、应用和验收记录都只保存在各自的目录里。回到原来的 checkout 可继续使用，也可以在新的 worktree 根目录重新运行 `npm run setup`。
- **没有生成新版**：用 `node bin/studio.mjs status <runId>` 查看原因。`REWORK` 表示需要按失败步骤返工，最多三轮；`BLOCKED` 或 `STALE` 时先解决阻塞或核对文件变动。若提示导出目录内容不同，先移走并保留手动修改的副本，再重开预览。
