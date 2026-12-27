export interface FenceOpening {
  prefix: string
  marker: string
  info: string
}

const FENCE_OPEN = /^(\s*(?:(?:>\s?)+)?)(`{3,}|~{3,})(.*)$/

export function parseFenceOpening(line: string): FenceOpening | null {
  const match = FENCE_OPEN.exec(line)
  if (!match) return null
  return {
    prefix: match[1] ?? '',
    marker: match[2],
    info: (match[3] ?? '').trim()
  }
}

export function stripFencePrefix(line: string, prefix: string): string {
  if (!prefix) return line
  if (line.startsWith(prefix)) return line.slice(prefix.length)
  const trimmed = prefix.trimEnd()
  if (line === trimmed) return ''
  if (trimmed && line.startsWith(trimmed)) {
    const next = line.slice(trimmed.length)
    return next.startsWith(' ') ? next.slice(1) : next
  }
  if (prefix.trim() === '') {
    let remove = 0
    while (remove < prefix.length && line[remove] === ' ') remove++
    return line.slice(remove)
  }
  return line
}

export function isFenceClosing(line: string, prefix: string, marker: string): boolean {
  const body = stripFencePrefix(line, prefix)
  const closing = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`)
  return closing.test(body)
}
