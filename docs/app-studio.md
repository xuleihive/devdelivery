# App Studio：从一句需求到右侧预览

**App Studio** 适合做本地看板、计算器、记事本这类交互式网页。它在当前仓库里生效，保留你已有的 **Dev Delivery** 和仓库里的 **DevDelivery**。生成的应用使用原生 HTML、CSS、JavaScript 和浏览器存储，不包含后端、真实登录或外部 API。

## 第一次打开 GitHub Copilot App

准备 Git、Node.js 22+、npm，并登录支持自定义 Agent 和子 Agent 的 GitHub Copilot。首次安装需要联网。在终端执行：

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
npm run setup
```

`setup` 安装浏览器检查依赖，优先使用本机 Chrome、Edge 或 Chromium，找不到时下载 Chromium。看到 `Browser ready` 后，在 GitHub Copilot 桌面应用中：

1. 点 **Sessions** 旁的 **+** → **Add local folder or repository** → **Open**，选择刚才的 `devdelivery` 文件夹。有些版本的入口叫 **Open local folder**。
2. 选 **This computer** 和 **Current checkout**，让会话用到刚安装好依赖的这份代码。在 **Review repository trust** 中核对并信任 [App Studio 扩展](../.github/extensions/app-studio/)和 [Run App Studio Preview 脚本](../.github/github-app.yml)。跳过信任仍能选择 Agent，但项目扩展会被禁用。
3. 在聊天框输入 `/agent app-studio` 并提交。看到 **Agent changed to App Studio** 就切换成功了。也可以用输入框下方的 Agent 选择器。**Autopilot** 控制执行模式，权限可按提示逐项批准，无需选择 **Allow all**。
4. 直接发送这句话，无需写任务文件：

> 帮我做一个读书清单，可以添加书名、标记已读、筛选未读和删除。空书名不能保存，刷新后保留清单。请用手机和桌面宽度验收，通过后在右侧打开。

可以在聊天里观察需求分析、规划、界面和逻辑两路开发、集成、独立审查与验证。浏览器会在 **390px 和 1280px** 下实际操作页面。状态达到 `ACCEPTED` 后，运行器将三个网页文件导出到 `apps/<runId>/`，在本机启动服务，Agent 请求打开右侧 **App Studio Preview**。

## 确认显示，继续修改

在同一仓库根目录执行 `node bin/studio.mjs status`。用返回的 `runId` 识别版本。服务只监听本机，连续两小时没有请求页面或资源后自动停止。

| 返回值 | 含义和下一步 |
| --- | --- |
| `running: true`、`shown: true` | 当前预览收到过显示回执。`method: copilot-canvas` 表示右侧 Canvas 可见时收到了页面就绪信号。手动关闭面板后回执仍保留。 |
| `running: true`、`shown: false` | 服务可用，尚未确认显示。可直接打开 `url`，或在 Copilot App 的 **Run** 菜单运行 **Run App Studio Preview**，让集成浏览器打开最近通过的应用。普通浏览器不会写 Canvas 回执。 |
| `running: false` | 没有运行中的预览。已有通过验收的版本时，用 `npm run preview` 重开最近一次预览。 |

第二次发送下面的需求，把 `app-1234abcd` 换成实际编号：

> 在 app-1234abcd 的读书清单上增加按书名搜索，保留原功能和数据格式。把新增、筛选、刷新和搜索都测一遍，打开新版预览。

Agent 会在新需求里填入 `"baseRun":"app-1234abcd"`，从已验收的代码开始，沿用仍适用的检查。新版生成独立编号，旧版目录保留。每个仓库同一时间只运行一个预览。浏览器存储与地址和浏览器环境有关，切换端口或客户端时数据可能不互通。

```sh
node bin/studio.mjs status app-1234abcd    # 查看该版本的状态、日志和截图路径
npm run preview -- app-1234abcd           # 切回指定的已验收版本
npm run stop                              # 停止本机预览
```

## 换用 VS Code 或终端

- **VS Code 桌面版**：克隆后直接运行 `npm run setup:vscode`，它包含基础安装和本地预览扩展。打开受信任的仓库根目录，执行 **Developer: Reload Window**，在 Copilot Chat 中选择 **App Studio**。若右侧编辑组没打开，执行 **App Studio: Open App Preview**。详见[扩展安装与排查](../editor/README.md)。
- **终端**：先运行 `npm run setup`，再安装并登录 GitHub Copilot CLI。用 `npm run app -- "帮我做一个能添加、完成和删除任务的看板，刷新后保留任务"`，打开输出的本机链接。纯终端没有右侧面板。

**模型用量**：`npm run app` 通过 Copilot CLI 请求模型。它和聊天建应用都会消耗 Copilot 用量，可能按[套餐与计费设置](https://docs.github.com/en/copilot/reference/copilot-billing)产生费用。只想看工作流时，可运行 `node bin/dd.mjs demo orders`，离线练习不请求模型。

**CLI 权限**：本次调用信任当前目录，自动允许读取和运行 `node` 命令。文件编辑工具仅预先获准写入 `scratch/**` 和 `.devdelivery/runs/**`。Node 进程仍以当前用户权限运行，会生成运行记录并导出应用。

## 常见问题

- **只看到原来的 Dev Delivery**：确认打开的文件夹直接包含 [`.github/agents/app-studio.agent.md`](../.github/agents/app-studio.agent.md)，检查当前分支，再新建本机会话输入 `/agent`。在 macOS 桌面应用中已验证仓库的 `app-studio`、`devdelivery` 和原有个人 `dev-delivery` 可以同时列出，无需复制到个人配置。若无法委派，检查客户端版本及组织是否允许自定义 Agent 和子 Agent。
- **浏览器或依赖缺失**：运行 `npm run studio:check`，按提示重新执行 `npm run setup`。非标准安装位置可用环境变量 `APP_STUDIO_BROWSER` 指向浏览器可执行文件。
- **新会话看不到依赖或上一次应用**：检查会话是否创建了另一个 worktree。安装的依赖、应用和验收记录都只保存在各自的目录里。回到原来的 checkout 可继续使用，也可以在新的 worktree 根目录重新运行 `npm run setup`。
- **可以切换 Agent，但没有 Canvas 或 Run 脚本**：回到 **Review repository trust** 检查是否信任当前版本的配置和扩展。若客户端或组织策略不支持，直接打开 `status` 返回的 `http://127.0.0.1:端口/`。
- **没有生成新版**：用 `node bin/studio.mjs status <runId>` 查看原因。`REWORK` 表示需要按失败步骤返工，最多三轮；`BLOCKED` 或 `STALE` 时先解决阻塞或核对文件变动。若提示导出目录内容不同，先移走并保留手动修改的副本，再重开预览。

[GitHub 官方说明：本机会话](https://docs.github.com/en/copilot/how-tos/github-copilot-app/agent-sessions) · [选择 Agent](https://docs.github.com/en/copilot/how-tos/github-copilot-app/customize-github-copilot-app) · [Canvas](https://docs.github.com/en/copilot/how-tos/github-copilot-app/working-with-canvas-extensions) · [仓库配置](https://docs.github.com/en/copilot/reference/github-copilot-app-reference/repository-configuration)
