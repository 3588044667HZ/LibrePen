export interface InlineMathMatch {
  from: number
  to: number
  tex: string
  display: boolean
}

const PATTERNS: Array<{ regex: RegExp; display: boolean }> = [
  { regex: /(?<![\\$])\$([^$\n]+?)(?<!\\)\$(?!\$)/g, display: false },
  { regex: /(?<!\\)\\\(([\s\S]*?)\\\)/g, display: false },
  { regex: /(?<!\\)\\\[([\s\S]*?)\\\]/g, display: true }
]

export function findInlineMath(text: string, offset = 0): InlineMathMatch[] {
  const matches: InlineMathMatch[] = []
  for (const { regex, display } of PATTERNS) {
    regex.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = regex.exec(text)) !== null) {
      matches.push({
        from: offset + match.index,
        to: offset + match.index + match[0].length,
        tex: match[1],
        display
      })
    }
  }
  return matches
}
