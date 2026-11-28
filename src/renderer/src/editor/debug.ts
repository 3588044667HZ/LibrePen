import type { EditorView } from '@codemirror/view'

const KEY = 'librepen:debug-emphasis'

export function emphasisDebugEnabled(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

if (emphasisDebugEnabled()) console.log('[LibrePen emphasis] diagnostics active')

export function debugEmphasis(label: string, data: Record<string, unknown>): void {
  if (!emphasisDebugEnabled()) return
  try {
    console.log('[LibrePen emphasis] ' + label, JSON.stringify(data))
  } catch {
    console.log('[LibrePen emphasis] ' + label, String(data))
  }
}

export function logEmphasisDom(view: EditorView): void {
  if (!emphasisDebugEnabled()) return
  requestAnimationFrame(() => {
    if (!view.dom.isConnected) return
    const nodes = Array.from(
      view.contentDOM.querySelectorAll<HTMLElement>(
        '.cm-md-strong, .cm-md-em, .cm-md-strike, .cm-md-inline-code'
      )
    )
    debugEmphasis('dom', {
      nodes: nodes.map((node) => ({
        className: node.className,
        text: node.textContent,
        weight: getComputedStyle(node).fontWeight,
        style: getComputedStyle(node).fontStyle,
        html: node.innerHTML.slice(0, 240)
      }))
    })
  })
}
