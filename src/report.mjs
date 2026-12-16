// The file must work from disk. Everything except optional sibling logs is embedded.
const escape = value => String(value ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const states = new Map([
  ['BUILDING', ['正在实现任务', 'active']],
  ['CHECKING', ['正在运行本地检查', 'active']],
  ['REVIEWING', ['等待审查与验证结论', 'active']],
  ['REWORK', ['本轮需要修改', 'warn']],
  ['BLOCKED', ['任务已阻塞', 'bad']],
  ['ACCEPTED', ['本地验收通过', 'good']],
  ['STALE', ['当前证据已失效', 'bad']],
])
const decisions = new Map([
  ['PASS', ['通过', 'good']],
  ['CHANGES_REQUESTED', ['要求修改', 'warn']],
  ['BLOCKED', ['阻塞', 'bad']],
])

function tag(label, tone = 'muted') {
  return `<span class="tag ${tone}">${escape(label)}</span>`
}

function logLink(path) {
  if (!path) return ''
  const local = String(path).replaceAll('\\', '/')
  if (!/^logs\/(?:[\w-]+\/)*[\w-][\w.-]*\.(?:log|txt|tap|json)$/i.test(local)) {
    return `<code>${escape(path)}</code>`
  }
  return `<a href="./${escape(local)}" target="_blank" rel="noopener noreferrer">查看日志</a>`
}

function result(label, item) {
  if (!item) return `<div class="result"><strong>${label}</strong><span>暂无执行记录</span></div>`
  const { pass, fail, exitCode } = item
  const counted = [pass, fail].every(n => Number.isSafeInteger(n) && n >= 0)
  const total = counted ? pass + fail : 0
  const bar = total ? `<progress max="${total}" value="${pass}" aria-label="${label}通过 ${pass} 项，失败 ${fail} 项"></progress>` : ''
  const numbers = counted
    ? `<span class="numbers"><b class="good">${pass}</b> 通过 <b class="${fail ? 'bad' : ''}">${fail}</b> 失败</span>`
    : '<span>无可用的测试计数</span>'
  return `<div class="result">
    <strong>${label}</strong>${numbers}
    <div class="footnote">${exitCode == null ? '无退出码' : '退出码 ' + escape(exitCode)} ${logLink(item.log)}</div>
    ${bar}
  </div>`
}

function testComparison(check, stale) {
  const label = stale ? tag('已失效', 'bad')
    : check.ok === true ? tag('满足要求', 'good')
    : check.ok === false ? tag('未满足要求', 'bad') : tag('待检查')
  const regression = check.regression
    ? '<p class="muted">回归检查要求同一组测试能在旧实现上复现原问题，并在候选版本上通过。</p>'
    : ''
  return `<article><h3>${escape(check.id)} ${label}</h3>
    <code>${escape(check.file)}</code>
    ${regression}
    ${check.regression || check.baseline ? result('旧实现', check.baseline) : ''}
    ${result('候选版本', check.candidate)}
    ${!stale && check.ok === false && check.reason ? `<p class="bad">${escape(check.reason)}</p>` : ''}
  </article>`
}

function criterion(text, index, checks, stale) {
  const mapped = checks.filter(c => c.covers.includes(index))
  let status = tag('待检查')
  if (stale) status = tag('证据失效', 'bad')
  else if (!mapped.length) status = tag('未映射', 'warn')
  else if (mapped.some(c => c.ok === false)) status = tag('检查未通过', 'bad')
  else if (mapped.every(c => c.ok === true)) status = tag('检查通过', 'good')
  return `<li><div>${escape(text)}<small>${mapped.map(c => escape(c.id)).join('、')}</small></div>${status}</li>`
}

function detailsList(title, items = []) {
  return items.length ? `<h4>${title}</h4><ul>${items.map(t => `<li>${escape(t)}</li>`).join('')}</ul>` : ''
}

function decision(title, report, stale) {
  if (!report) return `<article><h3>${title} ${tag('未收到报告')}</h3></article>`
  const verdict = decisions.get(report.status) ?? ['未确认', 'muted']
  return `<article>
    <h3>${title} ${stale ? tag('已失效', 'bad') : tag(...verdict)}</h3>
    <p class="body">${escape(report.summary)}</p>
    ${detailsList('发现的问题', report.findings)}
    ${detailsList('尚未验证', report.unchecked)}
  </article>`
}

function task(builder) {
  const dependencies = builder.dependsOn.length
    ? '依赖 ' + builder.dependsOn.map(escape).join('、') : '无前置任务'
  const files = builder.write.map(path => `<code>${escape(path)}</code>`).join('、')
  return `<article>
    <h3>${escape(builder.id)} ${builder.done ? tag('已完成', 'active') : tag('待完成')}</h3>
    <p>${escape(builder.goal)}</p>
    <small>${dependencies}</small>
    <small>写入范围　${files || '未指定'}</small>
  </article>`
}

function timeline(events) {
  if (!events.length) return '<p class="muted">暂无事件。</p>'
  const rows = events.map(e => {
    const t = new Date(e.at)
    const when = Number.isFinite(t.valueOf()) ? t.toISOString().replace('T', ' ').slice(0, 19) : '时间未知'
    return `<li><time>${when}</time><code>${escape(e.type)}</code>
      <span>${e.round != null ? '第 ' + escape(e.round) + ' 轮' : ''}</span>
      <div class="body">${escape(e.message)}</div></li>`
  }).join('')
  return `<details><summary>查看全部 ${events.length} 条事件，时间采用 UTC</summary>
    <ol class="history">${rows}</ol></details>`
}

/** Render a point-in-time view supplied by the controller. Never advance workflow state here. */
export function renderReport(view) {
  const { id, status, goal, candidate, round, maxRounds, message, builders = [],
    checks = [], reports = [], acceptance = [], events = [] } = view
  const [headline, tone] = states.get(status) ?? ['等待确认', 'muted']
  const stale = status === 'STALE'
  const demo = view.mode === 'demo'
  const scope = demo ? '离线演练使用参考实现和预设角色意见。测试数据来自本地执行。'
    : '角色意见由工作流接收并记录。测试数据来自本地执行。'
  const fingerprint = candidate
    ? `<details><summary><code>${escape(String(candidate).slice(0, 16))}…</code></summary>
        <code>${escape(candidate)}</code></details>` : '尚未生成'
  const heading = (index, text) => `<h2><span>${index}</span>${text}</h2>`
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>DevDelivery · ${headline} · ${escape(id)}</title>
  <style>${styles}</style>
</head>
<body>
  <header><div class="wrap">
    <strong class="brand"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true" fill="none">
      <path d="M6 6v19m0-7C6 10 24 16 24 7" stroke="#a8a3ff" stroke-width="3"/>
      <circle cx="6" cy="6" r="4" fill="#d5d3ff"/><circle cx="6" cy="25" r="4" fill="white"/>
      <circle cx="24" cy="6" r="5" fill="#68ddcb"/></svg>DevDelivery</strong>
    <span>本地运行报告　/　${demo ? '离线演练' : 'Copilot 协作'}</span>
  </div></header>

  <main class="wrap">
    <section class="hero">
      <div>
        <span class="state ${tone}">${escape(status)}</span>
        <h1>${headline}</h1>
        <p class="goal">${escape(goal)}</p>
      </div>
      <dl>
        <dt>运行编号</dt><dd><code>${escape(id)}</code></dd>
        <dt>当前轮次</dt><dd>${escape(round)} / ${escape(maxRounds)}</dd>
        <dt>候选指纹</dt><dd>${fingerprint}</dd>
      </dl>
    </section>
    <aside><strong>下一步</strong><span class="body">${escape(message) || '请复核本轮证据。'}</span></aside>
    <p class="scope">${scope}本报告仅涵盖本地任务，发布需另行授权和验证。</p>

    <div class="columns">
      <section>
        ${heading('01', '本地测试对照')}
        ${checks.map(c => testComparison(c, stale)).join('') || '<p>尚未配置检查。</p>'}
      </section>
      <section>
        ${heading('02', '验收条件与检查')}
        ${acceptance.length ? `<ol class="criteria">${acceptance.map((t, i) => criterion(t, i, checks, stale)).join('')}</ol>
          <p class="muted">每条状态汇总其关联检查的结果，具体断言见测试文件。</p>` : '<p>尚未登记验收条件。</p>'}
      </section>
    </div>
    <div class="columns">
      <section>
        ${heading('03', demo ? '预设角色意见' : '角色报告')}
        ${decision('独立审查', reports.find(r => r.role === 'reviewer'), stale)}
        ${decision('独立验证', reports.find(r => r.role === 'verifier'), stale)}
      </section>
      <section>
        ${heading('04', '实现任务与依赖')}
        ${builders.map(task).join('') || '<p>尚未分配实现任务。</p>'}
      </section>
    </div>
    <section class="log">${heading('05', '运行记录')}${timeline(events)}</section>
  </main>
  <footer class="wrap">DevDelivery　/　报告记录生成时的状态。文件有更新时，请重新查看运行结果。</footer>
</body>
</html>\n`
}

const styles = `
:root {
  --purple:#4934c8; --navy:#19183b; --line:#dedfed; --muted:#595b73;
  --teal:#007066; --red:#b32643; --amber:#925000;
  font:16px/1.65 system-ui,-apple-system,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
  color:var(--navy); background:#fff; overflow-wrap:anywhere; font-variant-numeric:tabular-nums;
}
* {box-sizing:border-box}
body, h1, h2, h3, h4, ol, dl, dd {margin:0}
ol {padding:0; list-style:none}
p,ul {margin:.5rem 0}
ul {padding-left:1.35em}
a,summary {color:var(--purple); text-underline-offset:.2em; cursor:pointer}
summary:hover {text-decoration:underline}
summary:focus-visible,a:focus-visible {outline:3px solid #8379ff; outline-offset:.25rem}
code,time {font: .88rem/1.55 ui-monospace,Consolas,monospace}
.wrap {width:min(1140px,90%); margin:auto}
header {background:linear-gradient(108deg,#1c1940 0%,#302689 55%,#4934c8); color:white}
header .wrap,.brand,h2,h3,.tag,.state {display:flex; align-items:center; gap:.7rem}
header .wrap {justify-content:space-between; padding-block:1.15rem; color:#f2efff; font-size:.91rem}
.brand {font-weight:750; font-size:1.28rem; letter-spacing:-.035em; color:white}
.hero,.columns {display:grid; grid-template-columns:minmax(0,1.3fr) minmax(0,1fr); gap:clamp(2rem,5vw,5rem)}
.hero {align-items:center; padding:2.4rem 0 1.7rem}
.state {font-size:.81rem; letter-spacing:.11em; font-weight:750; gap:.55rem}
.state::before,.tag::before {content:""; width:.55em; height:.55em; flex-shrink:0; border-radius:50%; background:currentColor}
h1 {font-size:clamp(1.95rem,3vw,2.65rem); letter-spacing:-.02em; line-height:1.24; margin:.35rem 0 .75rem}
.goal {font-size:1.1rem; margin:0}
dl {display:grid; grid-template-columns:auto minmax(0,1fr); gap:.4rem 1.4rem; border-left:2px solid var(--line); padding-left:2rem; font-size:.91rem}
dt,small,.scope,.muted,.footnote,footer {color:var(--muted)}
dd details[open]>code {display:block; margin:.5rem 0; user-select:all}
aside {display:flex; align-items:baseline; gap:1.3rem; padding:1rem 1.4rem; background:#eeebff; border-left:4px solid var(--purple)}
aside strong {flex-shrink:0; color:var(--purple)}
.scope,small,.footnote,footer, p.muted {font-size:.88rem}
small {display:block; margin-top:.2rem}
.scope {margin:.8rem 0 0}
.columns,.log {margin-top:2.6rem}
h2 {font-size:1.15rem; padding-bottom:.7rem; border-bottom:2px solid var(--navy)}
h2 span {font-weight:650; color:var(--purple); font-size:.92rem; letter-spacing:.05em}
h3 {font-size:1.08rem; justify-content:space-between; flex-wrap:wrap}
h4 {font-size:.93rem; margin-top:1rem}
article,.criteria li {padding:1.1rem 0; border-bottom:1px solid var(--line)}
article:last-child {border:0; padding-bottom:0}
article>code {color:var(--muted)}
.criteria li {display:flex; align-items:baseline; gap:.85rem; justify-content:space-between}
.criteria+p {margin-top:1rem}
.body {white-space:pre-wrap}
.tag {display:inline-flex; gap:.37rem; font-size:.82rem; font-weight:650; flex-shrink:0}
.good {color:var(--teal)}
.active {color:var(--purple)}
.warn {color:var(--amber)}
.bad {color:var(--red)}
.result {display:grid; grid-template-columns:5rem minmax(0,1fr) auto; align-items:baseline; gap:.5rem .7rem; margin-top:1rem}
.result strong {font-size:.95rem}
.numbers {font-size:.88rem}
.numbers b {font-size:1.65rem; line-height:1.2}
.numbers b+b {margin-left:.9rem}
.footnote a {margin-left:.4rem}
progress {display:block; grid-column:1/-1; width:100%; height:.5rem; background:#dd5272; border:none; appearance:none}
progress::-webkit-progress-bar {background:#dd5272}
progress::-webkit-progress-value {background:#008578}
progress::-moz-progress-bar {background:#008578}
.log details {margin:1rem 0}
.history li {display:grid; grid-template-columns:11rem 11rem 4rem minmax(0,1fr); gap:1rem; border-bottom:1px solid var(--line); padding:.8rem .1rem; font-size:.9rem}
.history code {color:var(--purple)}
footer.wrap {border-top:1px solid var(--line); margin-top:3.2rem; padding:1.4rem 0 2.7rem}
@media(max-width:960px) {
  .hero,.columns {grid-template-columns:minmax(0,1fr); gap:1.8rem}
  dl {padding-left:0; border:0}
  .history li {grid-template-columns:1fr 1fr auto; gap:.45rem .8rem}
  .history .body {grid-column:1/-1}
}
@media(max-width:540px) {
  header .wrap,aside {align-items:flex-start; flex-direction:column; gap:.2rem}
  .result {grid-template-columns:5rem minmax(0,1fr)}
  .footnote {grid-column:1/-1}
  .history li {grid-template-columns:1fr auto}
  time {grid-column:1/-1}
  .hero {padding:1.6rem 0; gap:1.1rem}
}
@media print {
  :root {font-size:10pt}
  .wrap {width:100%}
  header,header .wrap,.brand {background:white; color:var(--navy)}
  .brand svg {display:none}
  article,.criteria li,.history li {break-inside:avoid}
  h2 {break-after:avoid}
  .log details:not([open])>:not(summary) {display:block}
}`
