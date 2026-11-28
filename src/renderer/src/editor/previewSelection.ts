import { EditorSelection } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

function caretRangeAt(x: number, y: number): Range | null {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null
    caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null
  }
  if (doc.caretRangeFromPoint) return doc.caretRangeFromPoint(x, y)
  const position = doc.caretPositionFromPoint?.(x, y)
  if (!position) return null
  const range = document.createRange()
  range.setStart(position.offsetNode, position.offset)
  range.collapse(true)
  return range
}

function positionAtPoint(view: EditorView, x: number, y: number): number | null {
  const caret = caretRangeAt(x, y)
  if (!caret || !view.contentDOM.contains(caret.startContainer)) return null
  try {
    const position = view.posAtDOM(caret.startContainer, caret.startOffset)
    return Math.max(0, Math.min(view.state.doc.length, position))
  } catch {
    return null
  }
}

export function previewMouseSelection() {
  return EditorView.mouseSelectionStyle.of((view, event) => {
    if (event.button !== 0) return null
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return null
    if (event.detail > 1) return null
    if (!(event.target instanceof Node) || !view.contentDOM.contains(event.target)) return null
    if (event.target instanceof Element && event.target.closest('.cm-block')) return null
    const start = positionAtPoint(view, event.clientX, event.clientY)
    if (start === null) return null
    return {
      get: (current) => {
        const point = positionAtPoint(view, current.clientX, current.clientY)
        const fallback = view.posAtCoords({ x: current.clientX, y: current.clientY })
        const head = point ?? fallback ?? start
        return EditorSelection.single(start, head)
      },
      update: () => false
    }
  })
}
