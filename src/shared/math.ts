export interface InlineMathMatch {
  from: number
  to: number
  tex: string
  display: boolean
}

const INLINE_PATTERNS: Array<{ regex: RegExp; display: boolean }> = [
  { regex: /(?<![\\$])\$([^$\n]+?)(?<!\\)\$(?!\$)/g, display: false },
  { regex: /(?<!\\)\$\$([\s\S]+?)(?<!\\)\$\$/g, display: true },
  { regex: /(?<!\\)\\\(([\s\S]*?)\\\)/g, display: false },
  { regex: /(?<!\\)\\\[([\s\S]*?)\\\]/g, display: true }
]

export function findInlineMath(text: string, offset = 0): InlineMathMatch[] {
  const matches: InlineMathMatch[] = []
  for (const { regex, display } of INLINE_PATTERNS) {
    regex.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = regex.exec(text)) !== null) {
      matches.push({
        from: offset + match.index,
        to: offset + match.index + match[0].length,
        tex: match[1].trim(),
        display
      })
    }
  }
  return matches.sort((left, right) => left.from - right.from || left.to - right.to)
}

export type MathBlockDelimiter = '$$' | '\\['

export interface MathBlockMatch {
  startLine: number
  endLine: number
  tex: string
  marker?: string
  delimiter: MathBlockDelimiter
}

interface MathBlockOpening {
  delimiter: MathBlockDelimiter
  marker?: string
  content: string
}

const CONTAINER_PREFIX = /^\s*(?:(?:>\s*)+)?(?:(?:[-*+]|\d+[.)])\s+)?/

export function parseMathBlock(
  lines: string[],
  startLine: number,
  endLine: number
): MathBlockMatch | null {
  const rawFirst = lines[startLine] ?? ''
  const prefix = CONTAINER_PREFIX.exec(rawFirst)
  const marker = prefix?.[0].trim() || undefined
  const first = rawFirst.slice(prefix?.[0].length ?? 0)
  const opening = mathBlockOpening(first, marker)
  if (!opening) return null

  const close = opening.delimiter === '$$' ? '$$' : '\\]'
  const firstClose = opening.content.indexOf(close)
  if (firstClose >= 0) {
    return {
      startLine,
      endLine: startLine,
      tex: opening.content.slice(0, firstClose).trim(),
      marker,
      delimiter: opening.delimiter
    }
  }

  const body = [opening.content]
  let line = startLine + 1
  while (line <= endLine) {
    const raw = lines[line] ?? ''
    const closeIndex = raw.lastIndexOf(close)
    if (closeIndex >= 0) {
      const before = raw.slice(0, closeIndex)
      if (before.trim()) body.push(before)
      return {
        startLine,
        endLine: line,
        tex: trimMath(body),
        marker,
        delimiter: opening.delimiter
      }
    }
    body.push(raw)
    line++
  }
  return null
}

function mathBlockOpening(line: string, marker?: string): MathBlockOpening | null {
  if (line.startsWith('$$')) return { delimiter: '$$', marker, content: line.slice(2) }
  if (line.startsWith('\\[')) return { delimiter: '\\[', marker, content: line.slice(2) }
  return null
}

function trimMath(lines: string[]): string {
  let start = 0
  let end = lines.length
  while (start < end && lines[start].trim() === '') start++
  while (end > start && lines[end - 1].trim() === '') end--
  return lines.slice(start, end).join('\n').trim()
}
