// Machine-readable events avoid guessing test success from terminal text.
export default async function* results(events) {
  const cases = []
  let enqueued = 0
  let registered = false
  for await (const { type, data } of events) {
    // Each invocation runs one file. Node can report that file as a passing
    // test when it registers no tests. Real tests add another enqueue event
    // and newer runners also emit a child summary with a file and test count.
    if (type === 'test:enqueue') enqueued++
    if (type === 'test:summary' && data.file && data.counts?.tests > 0) registered = true
    if (type !== 'test:pass' && type !== 'test:fail') continue
    if (data.details?.type === 'suite') continue
    const error = data.details?.error
    const cause = error?.cause || error
    cases.push({
      name: data.name, pass: type === 'test:pass',
      skipped: Boolean(data.skip || data.todo),
      code: cause?.code || null,
      detail: cause?.message || error?.message || null
    })
  }
  // Keep failures for diagnostics. Test names and locations may legitimately
  // match the file-level event, even down to the first line and column.
  const results = registered || enqueued > 1 ? cases : cases.filter(item => !item.pass)
  yield JSON.stringify(results) + '\n'
}
