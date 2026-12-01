/**
 * Quote every CSV field and neutralize spreadsheet formula injection. Excel
 * and Sheets execute cells that start with `=`, `+`, `-` or `@`, so a food
 * name or note can smuggle a formula into an exported file.
 */
export function csvCell(value: unknown): string {
  let text = String(value ?? "")
  if (/^[=+\-@]/.test(text)) text = `'${text}`
  text = text.replace(/"/g, '""').replace(/[\r\n]+/g, " ")
  return `"${text}"`
}

/** Join one CSV row. Newlines are stripped inside the fields. */
export function csvRow(cells: unknown[]): string {
  return cells.map(csvCell).join(",")
}
