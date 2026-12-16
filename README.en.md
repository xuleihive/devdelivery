# DevDelivery

[中文](README.md) · [15-minute workshop](docs/workshop.md) · [CLI and task contract](docs/runtime.md) · [Architecture](docs/architecture.md)

Would your new regression test catch the bug in the old code? DevDelivery lets you check that with a small Node.js project, then try the same workflow with two developers working on different parts of a feature.

Use the offline demos to see how the checks work. For a hands-on build, select **DevDelivery** in VS Code and let GitHub Copilot delegate work to specialized agents. The workshop materials, role instructions and HTML report are in Chinese.

## Quick start

Open a terminal at the root of the extracted or cloned project. Use **Node.js 22 or later**. The demos use only built-in Node modules and run offline without a Copilot account.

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

## Build with GitHub Copilot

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

The CLI never initiates model requests. Copilot handles delegation and any associated usage. If your host lacks a required capability, the coordinator should identify the blocked step. You can also walk through the file handoffs [manually](docs/workshop.md#手动走完一次协作). The optional `/deliver orders` prompt file is for VS Code Local sessions that support prompt files.

The local runner, manual handoff protocol and offline demos have been tested. This release has not yet been verified end to end in a live Copilot session. Check actual tool permissions and delegation in your own host before using the workflow for a real task.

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
| Coordinator and six specialist profiles | [Workspace agents](.github/agents/) |
| Task validation and dependency checks | [Contract](src/contract.mjs) |
| Task packets, integration and recovery | [Workflow](src/workflow.mjs) |
| Candidate tests and regression evidence | [Checks](src/checks.mjs) |
| Local HTML report | [Report renderer](src/report.mjs) |
| Examples of rejected reports and retries | [Workflow tests](test/workflow.test.mjs) |

Run `npm test` to check the project itself. The exercise baselines deliberately contain failing tests, so use the project test script to limit discovery to the runner's own test suite.

## License

DevDelivery is available under the [MIT License](LICENSE).
