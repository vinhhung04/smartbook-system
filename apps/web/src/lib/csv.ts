/** One quoted CSV cell. Text that a spreadsheet would run as a formula gets a leading
 *  apostrophe; plain negative numbers stay numbers so a column can still be summed. */
export function escapeCsvCell(value: unknown): string {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
