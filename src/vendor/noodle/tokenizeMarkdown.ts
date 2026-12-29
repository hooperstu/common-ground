import type { CodeToken, CodeTokenizer } from './CodeEditor'

/**
 * Markdown highlighting for CodeEditor: headings, list markers, quotes,
 * emphasis, code and links, enough to read the source at a glance. Used
 * automatically when CodeEditor's language is "markdown" and no tokenizer is given.
 */
export const tokenizeMarkdown: CodeTokenizer = (line, state) => {
  const tokens: CodeToken[] = []
  const inFence = state === 'fence'
  if (/^\s*```/.test(line)) return { tokens: [{ start: 0, end: line.length, kind: 'comment' }], state: inFence ? null : 'fence' }
  if (inFence) return { tokens: [{ start: 0, end: line.length, kind: 'string' }], state }
  if (/^#{1,6}\s/.test(line)) return { tokens: [{ start: 0, end: line.length, kind: 'keyword' }], state: null }
  const list = /^\s*(?:[-*+]|\d+\.)\s(?:\[[ xX]\]\s)?/.exec(line)
  if (list) tokens.push({ start: 0, end: list[0].length, kind: 'operator' })
  if (/^\s*>/.test(line)) tokens.push({ start: 0, end: line.indexOf('>') + 1, kind: 'operator' })
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\[[^\]]*\]\([^)]*\))|(\|)/g
  for (let m; (m = re.exec(line)); ) {
    const kind = m[1] ? 'string' : m[2] ? 'name' : m[3] ? 'function' : 'punctuation'
    tokens.push({ start: m.index, end: m.index + m[0].length, kind })
  }
  return { tokens: tokens.sort((a, b) => a.start - b.start).filter((t, i, all) => i === 0 || t.start >= all[i - 1].end), state: null }
}
