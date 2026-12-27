import MarkdownIt from 'markdown-it'
import DOMPurify from 'dompurify'
import { findInlineMath } from './inlineMath'
import { renderKatexDeferred } from './mathRender'

const md = new MarkdownIt({
  html: false,
  linkify: true,
  breaks: false
})

function sanitize(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['code', 'strong', 'em', 's', 'del', 'a', 'br', 'mark', 'sub', 'sup'],
    ALLOWED_ATTR: ['href', 'title', 'target', 'rel']
  })
}

function inlineCodeRanges(text: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = []
  let index = 0
  while (index < text.length) {
    if (text[index] !== '`') {
      index++
      continue
    }
    const start = index
    while (index < text.length && text[index] === '`') index++
    const ticks = index - start
    let search = index
    let end = -1
    while (search < text.length) {
      if (text[search] !== '`') {
        search++
        continue
      }
      const runStart = search
      while (search < text.length && text[search] === '`') search++
      if (search - runStart === ticks) {
        end = search
        break
      }
    }
    if (end < 0) continue
    ranges.push({ from: start, to: end })
    index = end
  }
  return ranges
}

export function renderInlineMarkdown(text: string): string {
  const codeRanges = inlineCodeRanges(text)
  const matches = findInlineMath(text, 0).filter(
    (match) => !codeRanges.some((range) => match.from < range.to && match.to > range.from)
  )
  if (matches.length === 0) return sanitize(md.renderInline(text))

  const math: string[] = []
  let masked = ''
  let cursor = 0
  for (const match of matches) {
    masked += text.slice(cursor, match.from)
    const token = `@@LIBREPEN_MATH_${math.length}@@`
    masked += token
    const escaped = md.utils.escapeHtml(match.tex)
    math.push(
      `<span class="cm-table-math${match.display ? ' cm-table-math-display' : ''}" data-math-tex="${escaped}" data-math-display="${match.display ? '1' : '0'}">${escaped}</span>`
    )
    cursor = match.to
  }
  masked += text.slice(cursor)
  let html = sanitize(md.renderInline(masked))
  for (let index = 0; index < math.length; index++) {
    html = html.replace(`@@LIBREPEN_MATH_${index}@@`, () => math[index])
  }
  return html
}

export function hydrateInlineMarkdown(root: ParentNode, onRendered?: () => void): void {
  root.querySelectorAll<HTMLElement>('.cm-table-math[data-math-tex]').forEach((element) => {
    const tex = element.dataset.mathTex
    if (tex === undefined) return
    const display = element.dataset.mathDisplay === '1'
    renderKatexDeferred(tex, display, 'html', (rendered) => {
      if (rendered.error) {
        element.classList.add('math-error')
        element.textContent = display ? `$$${tex}$$` : `$${tex}$`
      } else {
        element.innerHTML = rendered.html
      }
      element.classList.remove('cm-table-math-pending')
      onRendered?.()
    })
  })
}
