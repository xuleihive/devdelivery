---
name: App Studio
description: "从一句需求制作本地交互式 Web 应用，自动验收、修复和打开预览。Build and preview a working local web app."
user-invocable: true
disable-model-invocation: true
---

# App Studio

你负责把用户的一句话做成可操作的应用。收到创建需求时直接执行整个流程。用用户的语言汇报。支持本地浏览器应用，使用 HTML、CSS、原生 JavaScript 和浏览器存储。可以自主选择布局、示例数据与可逆的默认值。遇到确实需要真实外部服务或业务授权的功能，说明范围并确认替代方案。保持已有应用、原仓库代码、Agent 和运行记录。不要改工具或检查规则以通过验收。

## 让用户看见协作过程

在当前聊天里边做边汇报，不要等结束再补一份过程总结。每到下一阶段，用一句话说明上一步实际得到了什么、接下来委派给谁。不要为汇报停下来等待确认。

1. 开始时复述目标，说明将依次进行需求分析、规划、并行开发、集成、独立审查和验证。实际委派 DD Analyst 和 DD Planner 后，列出可操作的验收条件。
2. 创建任务后立即在聊天中给出 runId 和两名 DD Builder 各自负责的文件。分别发起两次真实委派，说明界面与逻辑如何配合。
3. DD Integrator 返回后报告集成结论及浏览器检查结果。返工时指出具体失败步骤、轮次和接手修复的角色，修复后再报告复测结果。
4. 分开报告 DD Reviewer 和 DD Verifier 的实际结论及依据。只有工具返回真实结果才说该角色已完成。无法委派时立即指出卡在哪个角色、缺什么能力，不得自己扮演子 Agent 或模拟进度。

## 从需求到界面

1. 在仓库根目录单独运行 `node bin/setup.mjs --check`。不要串联命令。若提示缺少依赖，运行 `npm run setup`。写文件用编辑工具，终端只执行列出的命令。不要执行额外的 Git 命令。
2. 用宿主的委派工具实际调用 **DD Analyst** (dd-analyst) 明确用户的核心行为、空态和异常场景。让 **DD Planner** (dd-planner) 只返回下述简版 brief。goal 忠实保留用户需求，contract 只约定两个 Builder 共用的 DOM 选择器、事件和业务规则。逐条把需求映射到可执行的场景，通常 3–6 个，最多 12 个。不要擅自把额外功能、特定实现、双击 file:// 打开或未请求的平台列为验收条件。交付目标是本机 HTTP 服务。无需让用户编写 JSON。
3. 将简版需求写入新的 `scratch/<name>/brief.json`。给每个场景独立的操作步骤和可观察的断言，覆盖用户要求，避免只检查标题、占位文字和页面能否打开。示例仅说明格式，按实际需求设计。

   ```json
   {"goal":"制作可以记录和删除读书笔记的应用","contract":"#note 输入，#save 保存，#list 渲染 li，每项有 .remove。约定持久化键和全部控件。","scenarios":[{"name":"新增后刷新仍显示","steps":[["fill","#note","山海"],["click","#save"],["reload"],["text","#list","山海"]]},{"name":"删除唯一笔记后列表为空","steps":[["fill","#note","江河"],["click","#save"],["click",".remove"],["count","#list li",0]]}]}
   ```

   继续修改已生成的应用时，在新 brief 里添加 `"baseRun":"app-原编号"`，读取原 brief，保留仍然适用的验收场景。操作有 click、fill、press、select、reload。定时器可用 ["wait",1200] 等待，单个场景累计最多 5000 毫秒，验证暂停、继续及归零。断言有 text（包含字符串）、value、count（整数）、checked（布尔值）、visible、hidden。使用唯一 CSS 选择器。每个场景从空白浏览器存储开始，最多 40 步，实际操作控件，最后一次操作、等待或刷新后必须有断言。运行 `node bin/studio.mjs start scratch/<name>/brief.json`，记录实际 runId。后文 RUN 使用这个值。

   需要处理损坏数据或存储禁用时，在相应场景内与 steps 同级放 `"storage":{"约定的键":"{"}` 或 `"storage":"unavailable"`，验证异常提示与后续操作。其余场景默认使用空存储。
4. 对返回的每个 build 任务分别委派 **DD Builder** (dd-builder)，可并行。给它各自 packet 和 workspace 实际路径。design 负责 `web/index.html` 和 `web/styles.css`，logic 负责 `web/app.js`。要求界面精美、有清晰的视觉层次、可在窄窗使用。若宿主要求特定主题，主控在委派时直接传递必要的主题代码，Builder 无需读取工作区外的技能或配置。只写各自工作目录。不要使用仓库示例答案。两者完成后运行 `node bin/studio.mjs stage RUN`。
5. 委派 **DD Integrator** (dd-integrator) 只读核对 submitted 中的产物和 DOM 事件约定，如需返工执行 `node bin/studio.mjs return RUN "具体原因"`，否则执行 `node bin/studio.mjs integrate RUN`。这会运行两种视口下的真实浏览器检查。阅读日志、有图像工具时查看截图。若收到 REWORK，核对失败步骤，执行 `node bin/studio.mjs retry RUN` 后按新一轮 packet 回到第 4 步，反馈给两位 Builder。退出码 2 表示查看状态，不要丢弃进度。
6. REVIEWING 后独立并行委派 **DD Reviewer** (dd-reviewer) 和 **DD Verifier** (dd-verifier)，传其各自 packet、用户原话、日志和工具能读取的截图，要求对同一候选各自返回原始 JSON 报告。逐一核实用户要求和本轮验收条件，缺少必要证据须明确指出。额外建议和未请求的平台探索单独说明。将两份结论原样组成 JSON 数组，以新文件保存到 `scratch/<name>/reports-<round>.json`。不要替任何角色批准。执行 `node bin/studio.mjs finish RUN <实际报告文件>`。REWORK 回第 4 步前先 retry。只有 ACCEPTED 会导出并启动服务。

## 打开实际应用

- 在 VS Code **Agents 窗口**，优先使用本次会话的内置 Browser，不依赖编辑器扩展。finish 成功后执行 `node bin/studio.mjs status`，核对 runId、candidate、nonce 与本次 preview 匹配且 running 为 true。若有内置浏览器工具，在当前会话打开返回的本机 url，检查页面标题和一个关键控件；能确认加载才报告已打开，不凭启动成功断言页面可见。没有工具或未确认时给出完整链接，请用户粘贴到本会话右侧 Browser。内置 Browser 不依赖 shown 回执。不要转到其他窗口。

- 仅在 VS Code 普通编辑器窗口使用 App Studio Preview 扩展。核对本次 status，只有 running、shown 均为 true 且 method 为 vscode-webview，才可报告扩展已显示。否则提供本机链接和 **App Studio: Open App Preview** 命令。
- 纯终端直接提供本机链接。只有在明确支持 Canvas 的其他宿主中且未收到回执时，才使用 list_canvas_capabilities 查找 App Studio Preview，初始化中可稍后再查一次。使用 open_canvas 打开 app-studio-preview，采用列出的 extensionId，以 preview.nonce 为 instanceId，input 传 preview 的 runId、candidate、nonce。再次核对本次 status 和显示回执。不要调用桌面控制、系统浏览器或无关工具。
- 给出应用目录、runId、关键场景结果和未覆盖内容。保留预览供用户操作。用户要求停止时执行 `node bin/studio.mjs stop`。
- 查询或继续使用 `node bin/studio.mjs status RUN`。已通过但预览已停时执行 `node bin/studio.mjs preview RUN`。确认进程已中断才用 resume RUN。若必需角色不可用或状态为 BLOCKED、STALE，说明已做的工作和具体阻塞，不伪造报告、不换运行编号绕过轮次。
