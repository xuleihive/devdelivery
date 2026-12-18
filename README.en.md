# DevDelivery

**Describe a local web app in one sentence.** App Studio uses GitHub Copilot agents to build the interface and behavior, then checks the app in a real browser at desktop and phone widths. Once accepted, it starts a local server and requests a preview in the right panel.

[中文](README.md) · [App Studio guide (Chinese)](docs/app-studio.md) · [Offline demos](#devdelivery-offline-demos) · [15-minute workshop](docs/workshop.md) · [CLI and task contract](docs/runtime.md) · [Architecture](docs/architecture.md)

## Start in the GitHub Copilot desktop app

Use Git, Node.js 22+, npm and a signed-in Copilot client with custom agents and subagent support. Setup checks for a local browser and downloads Chromium if needed.

```sh
git clone https://github.com/xuleihive/devdelivery.git
cd devdelivery
npm run setup
```

1. Select **+** beside **Sessions** → **Add local folder or repository** → **Open**. Pick the cloned `devdelivery` folder, **This computer** and **Current checkout**.
2. In **Review repository trust**, review and accept the [App Studio extension](.github/extensions/app-studio/) and the [Run App Studio Preview script](.github/github-app.yml). Skipping trust lets you select the agent but disables repository extensions.
3. Enter `/agent app-studio` in chat and submit it. When you see **Agent changed to App Studio**, try this prompt:

> Build a Chinese scoreboard for a blue team and a red team. Give each team a button to add one point, let me undo the most recent point and keep the scores after a refresh. Open the local preview on the right.

![An actual Copilot build during a browser check at 1280px. Each team has scored twice.](docs/app-studio-scoreboard.png)

Try adding one blue point and two red points. Refresh to check the score is still **1 : 2**, then undo to get **1 : 1**. Each generation can produce a different design.

We verified agent selection in the macOS app. The repository provides `app-studio` and `devdelivery`, which can appear alongside a personal `dev-delivery` in `/agent`. You can approve tools individually. Delegation and display depend on the client, permissions and acceptance results.

Find the exported HTML, CSS and JavaScript in `apps/<runId>/`. If the panel stays closed, use **Run** → **Run App Studio Preview** or open the URL from `node bin/studio.mjs status`. The field `running: true` confirms a live server. Only `shown: true` confirms the preview received a display acknowledgment. Use `npm run stop` to stop the server.

## VS Code or terminal

- **VS Code desktop**: After cloning, run `npm run setup:vscode` for both setup and the [preview extension](editor/README.md). Open the repository root, run **Developer: Reload Window** and select **App Studio** in Copilot Chat.
- **Terminal**: After `npm run setup`, sign in to GitHub Copilot CLI. Run `npm run app -- "Build a local task board with add, complete and delete actions"` and open the printed URL.

**Usage and cost:** `npm run app` sends model requests through Copilot CLI. Like building an app in chat, this consumes Copilot usage and may incur charges depending on your [plan and billing settings](https://docs.github.com/en/copilot/reference/copilot-billing).

## DevDelivery offline demos

Would a new regression test catch the bug in the old code? Try both exercises from the repository root using Node.js 22+ alone. They need no setup, Copilot account or model requests. The workshop materials, role instructions and HTML report are in Chinese.

```sh
node bin/dd.mjs demo percentage
node bin/dd.mjs demo orders
```

Open the HTML file shown in the `report` field in a browser. Each run gets a new directory under `.devdelivery/runs/<runId>/`. The report links to individual test results.

| Exercise | Baseline | Reference solution | What to inspect |
| --- | --- | --- | --- |
| [Percentage bounds](examples/percentage/) | 6 pass, 2 fail | 8 pass | The old code lets a negative integer and a negative fraction through. The same two assertions pass after the fix. |
| [Order CSV export](examples/orders/) | 10 fail | 10 pass | Two independent changes must agree on the response format and what the page does when access is denied. |

**What the demo does.** The runner copies the bundled reference implementation into separate work directories and runs real tests against the candidate and the baseline. It then supplies preset reviewer and verifier responses to illustrate the handoff. No model runs during a demo.

![Local order export report with test comparisons, acceptance criteria and role feedback](docs/report.png)

## Run the orders exercise with DevDelivery in VS Code

1. Open the repository root in VS Code and sign in to GitHub Copilot. Use a session that supports workspace custom agents and delegation to subagents.
2. Select **DevDelivery** in the chat agent picker. If it is missing, check that VS Code has discovered the [workspace agent files](.github/agents/), then start a new chat.
3. Send a request like this one.

```text
Complete the orders exercise. Ask two DD Builders to implement the API
and the page behavior in their own workspaces. Leave solution/ unread.
Have DD Reviewer and DD Verifier independently assess the same integrated
candidate. Reply in English with the local report, checks and any gaps.
```

Look for actual delegation calls in the chat. The coordinator starts a local run, passes each ready packet to its Builder and submits the resulting files. The runner integrates the files and executes the tests. On success, the coordinator requests two independent reports for the same candidate. The [review skill](.github/skills/dd-evidence/SKILL.md) describes how to check the evidence.

`node bin/dd.mjs` never initiates model requests. Copilot handles delegation and any associated usage. If your host lacks a required capability, the coordinator should identify the blocked step. You can also walk through the file handoffs [manually](docs/workshop.md#手动走完一次协作). The optional `/deliver orders` prompt file is for VS Code Local sessions that support prompt files.

The local runner, manual handoffs and offline demos have been tested. To verify delegation for your task, compare the activity in your Copilot session with the run ID and candidate version in the report.

## Use a custom task

Copy [the order contract](examples/orders/task.json) and its [source directory](examples/orders/source/) into a new folder such as `scratch/my-task/`. Replace the example with your own trusted, self-contained Node.js code and fixed tests. Specify the acceptance criteria, each Builder's files and dependencies, and the checks that cover each criterion. A custom task needs only `task.json` and `source/`.

```sh
node bin/dd.mjs start scratch/my-task/task.json --id my-task
node bin/dd.mjs next my-task
node bin/dd.mjs status my-task
```

Use a fresh ID for a new run. To continue, give the existing ID to DevDelivery or follow the `next` actions yourself. Keep all commands in the same project directory. `start` prepares workspaces and waits for contributions.

If the integrator finds an interface mismatch, the coordinator can return the assembled files for rework. A retry starts from the previous candidate, keeps the feedback and requires new checks and reports. Reports carry the run ID, round, role and candidate fingerprint. A previous round's approval cannot satisfy a new round even if the file contents match.

## What acceptance covers

`ACCEPTED` means the declared local checks passed and both required reports were accepted for that round. In a demo those reports are presets. In collaborative runs the runner validates report fields and version bindings. Use the host's activity history to verify who performed the work.

The examples check pure functions. Testing a download instruction leaves actual browser downloads outside the scope of the exercise. To take a copy of an accepted candidate, choose a new directory outside the run records and use the following command after the example run reaches `ACCEPTED`.

```sh
node bin/dd.mjs export my-task scratch/my-task-result
```

The runner checks the exported copy against the candidate fingerprint. Merging and deployment remain separate decisions. Run only code and tests you trust. The runner gives tasks separate directories, while test processes still run with your operating system permissions.

## Explore the implementation

| Component | Where to look |
| --- | --- |
| Two coordinators and six specialist profiles | [Workspace agents](.github/agents/) |
| Browser actions, assertions and screenshots | [App Studio browser suite](src/studio-browser.mjs) |
| Task validation and dependency checks | [Contract](src/contract.mjs) |
| Task packets, integration and recovery | [Workflow](src/workflow.mjs) |
| Candidate tests and regression evidence | [Checks](src/checks.mjs) |
| Local HTML report | [Report renderer](src/report.mjs) |
| Examples of rejected reports and retries | [Workflow tests](test/workflow.test.mjs) |

Run `npm run setup` once, then `npm test` to check the project itself. The exercise baselines deliberately contain failing tests, so use the project test script to limit discovery to the project's own test suite.

## License

DevDelivery is available under the [MIT License](LICENSE).
