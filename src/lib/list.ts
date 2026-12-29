export type ListRow = { name: string; query: string; line: string }

/** "Name, postcode or address" lines, one per person. The name is optional. */
export function parseList(text: string): ListRow[] {
  return text.split('\n').map((l) => l.trim()).filter(Boolean).map((line) => {
    const i = line.indexOf(',')
    return i > 0 ? { name: line.slice(0, i).trim(), query: line.slice(i + 1).trim(), line } : { name: '', query: line, line }
  })
}
