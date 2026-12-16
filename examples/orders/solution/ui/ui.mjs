export function exportAction(response) {
  if (response?.status === 200 && typeof response.csv === 'string') {
    return { kind: 'download', filename: 'orders.csv', content: response.csv }
  }
  const message = response?.status === 403 ? '没有导出权限' : '导出失败，请稍后重试'
  return { kind: 'error', message }
}
