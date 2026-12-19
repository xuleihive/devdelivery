# DevDelivery

**Ask GitHub Copilot to build an app in the VS Code Agents window.** Import one workflow and six specialist roles, then follow the handoffs in your conversation.

[![Import DevDelivery into VS Code](https://img.shields.io/badge/VS_Code-Import_DevDelivery-007ACC?style=for-the-badge)](https://vscode.dev/redirect?url=vscode%3A%2F%2Fchat-plugin%2Finstall%3Fsource%3Dxuleihive%252Fdevdelivery%26plugin%3Ddevdelivery)

[Import into VS Code](https://vscode.dev/redirect?url=vscode%3A%2F%2Fchat-plugin%2Finstall%3Fsource%3Dxuleihive%252Fdevdelivery%26plugin%3Ddevdelivery) · [中文](README.md) · [Plugin guide and troubleshooting](plugins/devdelivery/README.md)

1. Click the button, allow your browser to open VS Code, check the source **xuleihive/devdelivery**, and confirm installation of the **devdelivery** plugin in VS Code.
2. Use a signed-in **Copilot** session in the **Agents** window. To try it without a project, choose **New Quick Chat** (**No Workspace**) and send:

> Use DevDelivery to build a counter with Chinese labels. Let me add one, reset the count and keep the value after a refresh.

No clone, folder picker, terminal command or `/agent` required. You can keep your existing personal **Dev Delivery** agent. Copilot selects skills by matching the request to their descriptions, so mention **DevDelivery** by name. If an existing session hasn't picked up the plugin, start a fresh Quick Chat.

## Follow the actual handoffs

Expand the subagent calls in the conversation and inspect the tasks and results:

| Stage | What to look for in the counter example |
| --- | --- |
| Analysis → planning | How do the Analyst and Planner turn persistence across reloads into a concrete test? |
| Parallel development | Look for two Builder calls, one for the interface and one for the logic. How do they agree on the controls and display? |
| Integration | Does the Integrator check that the buttons match their event handlers? Who handles a mismatch? |
| Independent checks | Do the Reviewer and Verifier give separate findings for the same version? |

A written recap alone cannot confirm delegation. The **Browser** preview on the right depends on session tools and permissions. If the page opens, increment twice, refresh, reset, then refresh again. Expect **2, 2, 0, 0**.

[Plugin source](plugins/devdelivery/) · [Copilot usage and billing](https://docs.github.com/en/copilot/reference/copilot-billing) · [MIT license](LICENSE)

<details>
<summary>Optional: repository-based App Studio, offline demos and workshop materials</summary>

[App Studio guide (Chinese)](docs/app-studio.md) · [15-minute workshop](docs/workshop.md) · [CLI and task contract](docs/runtime.md) · [Architecture](docs/architecture.md)

The following exercises use a separate local runner. Clone this repository only if you want to explore the reports, rework and version checks.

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

Run `npm test` to check the project itself. Run `npm run setup` once before the first test. The exercise baselines deliberately contain failing tests, so use the project test script to limit discovery to the project's own test suite.

</details>

## License

DevDelivery is available under the [MIT License](LICENSE).
