function csvField(value) {
  const text = String(value)
  if (/[",\r\n]/.test(text)) return '"' + text.replaceAll('"', '""') + '"'
  return text
}

export function exportOrders(user, orders) {
  const storeId = user?.storeId
  if (user?.canExport !== true || typeof storeId !== 'string' || !storeId.trim()) {
    return { status: 403 }
  }

  const rows = ['id,item']
  for (const order of orders) {
    if (order.storeId === storeId) rows.push([order.id, order.item].map(csvField).join(','))
  }
  return { status: 200, csv: rows.join('\r\n') + '\r\n' }
}
