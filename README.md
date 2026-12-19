# DevDelivery

**在 VS Code 的 Agents 窗口里用 GitHub Copilot 体验多 Agent 协作。** 你只需发一句需求，再看主控如何委派分析、规划、开发、集成和独立验收任务。**App Studio** 是这个仓库提供的自定义 Agent，直接在聊天里选。它与已有的个人 **Dev Delivery**、下方订单练习用的 **DevDelivery** 可以共存。

[English](README.en.md) · [App Studio 使用与排查](docs/app-studio.md) · [DevDelivery 离线练习](#devdelivery-离线练习) · [15 分钟工作坊](docs/workshop.md) · [运行器](docs/runtime.md) · [架构](docs/architecture.md)

## 在 VS Code 开始

准备 Git、Node.js 22+、npm 和 VS Code 桌面版。登录 GitHub Copilot，确认账号支持自定义 Agent 和子 Agent。首次在终端执行：

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
npm run setup
```

1. 在 VS Code 点 **Open in Agents**。如果左侧已有 **New Session、Automations、Customizations**，你就在目标窗口。点左上角 **＋ New Session**（Mac：⌘N）。
2. 在输入框上方选择 **This Computer**，点旁边的**当前工作区名称** → **Open Folder…**，选刚克隆的 `devdelivery` 根目录。核对路径后选择 **Trust Folder & Continue**。确认工作区显示 `devdelivery`，使用 **Branch** 和 **Copilot**。
3. 在输入框键入 `/agent`，按 **Tab** 展开角色，选 **App Studio**，按 **Enter**。确认聊天里出现 `Selected agent: App Studio`。**Autopilot** 控制执行模式，不负责选择角色。
4. 发送下面一句需求，按提示批准本次操作：

> 帮我构建一个中文双队记分牌，蓝队和红队各有一个加分按钮，可以撤销最近一次加分，刷新保留比分，完成后在右侧打开本地预览。

**实测范围（macOS，VS Code 1.151.1）：** 已从新克隆的仓库选择 App Studio，看到会话开始执行环境检查。后续委派需要按下方步骤在会话里核对。

## 看懂这次协作

先看聊天里的子 Agent 调用记录。**DD Analyst** 提炼需求，**DD Planner** 设计验收场景。接着找两次 **DD Builder** 调用：一个做界面，一个写交互。重点看 **DD Integrator** 如何处理两边约定不一致的情况，以及 **DD Reviewer** 和 **DD Verifier** 是否独立检查同一版本。

拿到运行编号后，用 `node bin/studio.mjs status app-1234abcd`（换成实际编号）对照轮次、检查结果和下一步。**判断是否发生了真实委派，要看聊天里的调用记录。** [逐步核对协作与返工](docs/app-studio.md#跟踪一次真实委派)。

验收通过后，在当前会话右侧查看 **Browser**。若没有自动打开，把 `node bin/studio.mjs status` 返回的本机网址粘到该面板。

![Copilot 实际生成的双队记分牌，浏览器在 1280px 下分别给两队加了两分](docs/app-studio-scoreboard.png)

试着给蓝队加一分，再给红队加两分。刷新后比分应为 **1 : 2**，按一次撤销应变成 **1 : 1**。图片是一次实际生成的结果，每次的界面可能不同。

聊天会消耗 Copilot 用量，费用取决于[套餐与计费设置](https://docs.github.com/en/copilot/reference/copilot-billing)。[可选的终端用法](docs/app-studio.md#可选的终端用法)。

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

执行 `npm test` 检查项目。首次测试前请运行 `npm run setup`。练习起始代码特意保留了缺陷，直接对它们执行测试会看到预期的失败。

本项目面向可信的本地 Node.js 小型任务。独立目录和工具配置可以减少误写，测试进程仍拥有当前用户的系统权限。只运行自己核实过的源码与测试。运行器不会验证模型身份、自动修改原工程或部署到生产环境。

项目采用 [MIT 许可证](LICENSE)。欢迎参考[参与改进](CONTRIBUTING.md)提出建议。
