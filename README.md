# DevDelivery

**用一句话让 GitHub Copilot 的 App Studio 构建本地交互网页。** 多个 Agent 分工实现界面和逻辑，在桌面和手机宽度下操作页面。验收通过后，App Studio 启动本机服务并请求在右侧打开应用。

[English](README.en.md) · [App Studio 使用与排查](docs/app-studio.md) · [DevDelivery 离线练习](#devdelivery-离线练习) · [15 分钟工作坊](docs/workshop.md) · [运行器](docs/runtime.md) · [架构](docs/architecture.md)

## 在 GitHub Copilot 桌面应用里试一次

准备 Git、Node.js 22+ 和 npm，登录支持自定义 Agent 和子 Agent 的 GitHub Copilot。首次安装会检查本机浏览器，必要时下载 Chromium。

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
npm run setup
```

1. 点 **Sessions** 旁的 **+** → **Add local folder or repository** → **Open**，选择刚克隆的 `devdelivery` 根目录。选择 **This computer** 和 **Current checkout**。
2. 在 **Review repository trust** 中核对并信任 [App Studio 扩展](.github/extensions/app-studio/) 和 [Run App Studio Preview 脚本](.github/github-app.yml)。跳过信任仍能选 Agent，但项目扩展会被禁用。
3. 在聊天框输入 `/agent app-studio` 并提交。看到 **Agent changed to App Studio** 后，发送下面的需求：

> 帮我构建一个中文双队记分牌，蓝队和红队各有一个加分按钮，可以撤销最近一次加分，刷新保留比分，完成后在右侧打开本地预览。

![Copilot 实际生成的双队记分牌，浏览器在 1280px 下分别给两队加了两分](docs/app-studio-scoreboard.png)

试着给蓝队加一分，再给红队加两分。刷新后比分应为 **1 : 2**，按一次撤销应变成 **1 : 1**。图片是一次实际生成的结果，每次的界面可能不同。

在 macOS 桌面应用中已验证上述 Agent 切换。`/agent` 列表中的 `app-studio` 和 `devdelivery` 来自这个仓库，已有的个人 `dev-delivery` 可以同时保留。无需开启 **Allow all**。实际委派与预览取决于客户端能力、权限和验收结果。

应用导出到 `apps/<runId>/`。若右侧未显示，可在 **Run** 中选择 **Run App Studio Preview**，或用 `node bin/studio.mjs status` 获取本机链接。`running: true` 表示服务可用，`shown: true` 表示收到过显示回执。[继续修改、切换版本和停止预览](docs/app-studio.md#确认显示继续修改)。

## 也可以用 VS Code 或终端

- **VS Code 桌面版**：克隆后直接运行 `npm run setup:vscode`，它包含基础安装和[预览扩展](editor/README.md)。打开仓库根目录，执行 **Developer: Reload Window**，在 Copilot Chat 里选择 **App Studio**。
- **终端**：完成 `npm run setup` 并登录 GitHub Copilot CLI 后，执行 `npm run app -- "帮我构建一个能新增、完成和删除任务的本地看板"`。用浏览器打开输出的网址。

**用量与费用**：`npm run app` 会调用 Copilot CLI 请求模型。和在聊天中创建应用一样，会消耗 Copilot 用量，可能按[账户套餐与计费设置](https://docs.github.com/en/copilot/reference/copilot-billing)产生费用。

## DevDelivery 离线练习

想先了解测试如何抓住旧代码中的缺陷？克隆后在仓库根目录执行以下命令。两个练习只依赖 Node.js 22+ 内置模块，无需运行 `setup`、登录 Copilot 或调用模型。

```sh
node bin/dd.mjs demo percentage
node bin/dd.mjs demo orders
```

打开终端输出的 `report` 路径。它指向本地 HTML 文件，可以直接在浏览器打开。每次运行生成独立编号，结果保存在 `.devdelivery/runs/<runId>/`。

| 练习 | 起始代码 | 参考实现 | 值得观察的地方 |
| --- | --- | --- | --- |
| [百分比修复](examples/percentage/) | 6 项通过，2 项失败 | 8 项通过 | 同一组断言能否抓到负整数和负小数漏过下限的问题 |
| [订单 CSV 导出](examples/orders/) | 10 项都未通过 | 10 项通过 | 两个模块各自完成后，下载、拒绝和跨模块行为如何一起验收 |

`demo` 在独立目录里应用随项目提供的参考实现，使用预设的两份角色意见，现场执行基线和候选测试。运行器生成的 `ACCEPTED` 只表示这次本地验收通过。报告中可以查看每个测试的名称、断言结果和退出码。

![订单演练的本地 HTML 报告，展示测试对照、验收条件与角色意见](docs/report.png)

## 在 VS Code 里用 DevDelivery 做订单练习

1. 打开仓库根目录，使用已登录 GitHub Copilot 且支持自定义 Agent 和子 Agent 的 VS Code 会话。
2. 在聊天的 Agent 选择器中选 **DevDelivery**。如果没有看到它，检查工作区自定义项是否已加载，再新建会话。
3. 发送下面这段任务。观察子 Agent 的实际调用记录，并在本地报告里核对它们检查的版本。

```text
请完成 orders 练习。让两个 Builder 分别实现接口和页面行为，
不要读取 solution。集成后请独立审查和验证同一候选，
最后给出本地报告、通过的检查和仍未覆盖的场景。
```

协作模式使用 `start` 创建任务。主控负责委派并调用本地运行器。运行器按依赖生成工作目录和任务包，接收产物，执行固定测试，再等待 Reviewer 和 Verifier 分别返回报告。角色调用由 Copilot 宿主提供，`node bin/dd.mjs` 本身不会发起模型请求。支持提示文件的 VS Code Local 会话还可以尝试 `/deliver orders`。

本地运行器、手动协作协议与离线演练已有测试。要确认这次协作由不同角色实际完成，请在自己的 Copilot 会话中查看委派记录，并对照报告中的运行编号和候选版本。

遇到缺失的委派能力时，主控会按角色说明指出卡在哪一步。也可以用[手动练习](docs/workshop.md#手动走完一次协作)理解每个交接动作。

## 为什么要绑定候选版本

一次任务可能在等待审查时被再次修改。为了判断一份迟到的 PASS 还能不能用，运行器同时核对运行编号、轮次、角色和候选指纹。即使两轮代码内容相同，上一轮的报告也不能用于新一轮。

```mermaid
flowchart LR
  T[目标和验收条件] --> P[接口约定与任务依赖]
  P --> A[后端 Builder]
  P --> B[前端 Builder]
  A --> C[集成并固定候选]
  B --> C
  C --> X{执行本地检查}
  X -->|通过| R[独立审查]
  X -->|通过| V[独立验证]
  R --> G{同一候选的两份结论}
  V --> G
  G -->|两份通过| D[本地验收完成]
  X -->|失败| F[保留反馈并返工]
  G -->|要求修改| F
  F --> P
```

## 用在自己的任务上

把 [orders 契约](examples/orders/task.json) 和 `source/` 复制到新的任务目录。写清目标、可观察的验收条件、每个 Builder 的读写文件和依赖，准备可信的 Node 测试。自定义任务只需要 `task.json` 和 `source/`。

```sh
node bin/dd.mjs start scratch/my-task/task.json --id my-task
node bin/dd.mjs next my-task
```

真实任务按 [命令协议](docs/runtime.md) 继续，或让 DevDelivery 接手既有运行。每个任务的最终结果都留在本地。需要取出代码时，`export` 只向新目录复制验收通过的候选。

## 项目布局

| 目录 | 适合从哪里读起 |
| --- | --- |
| [两个主控和六个专业 Agent](.github/agents/) | App Studio 与 DevDelivery 如何委派同一组角色 |
| [应用验收](src/studio-browser.mjs) | 浏览器操作、断言、两种屏幕宽度和截图 |
| [证据检查 Skill](.github/skills/dd-evidence/SKILL.md) | 按验收条件复核代码、基线和日志 |
| [两个练习](examples/) | 目标、固定测试、起始代码和参考实现 |
| [本地运行器](src/) | 依赖、范围检查、集成、状态、报告与恢复 |
| [自动化测试](test/) | 观察过期报告、写入冲突、缺少证据时的实际处理 |

首次运行 `npm run setup` 后执行 `npm test` 检查项目。练习起始代码特意保留了缺陷，直接对它们执行测试会看到预期的失败。

本项目面向可信的本地 Node.js 小型任务。独立目录和工具配置可以减少误写，测试进程仍拥有当前用户的系统权限。只运行自己核实过的源码与测试。运行器不会验证模型身份、自动修改原工程或部署到生产环境。

项目采用 [MIT 许可证](LICENSE)。欢迎参考[参与改进](CONTRIBUTING.md)提出建议。
