import { WidgetType, type EditorView } from '@codemirror/view'
import { parseMathBlock } from '@shared/math'
import { renderKatexDeferred, requestMathMeasure } from '../mathRender'
import { editBlock } from './blockState'
import { applyIconButton } from './iconButton'
import type { BlockDescriptor, BlockWidgetFactory } from './types'
import '../../styles/code-math.css'

interface MathParts {
  tex: string
  openingLength: number
  marker?: string
}

function splitLine(line: string): string {
  return line.endsWith('\r') ? line.slice(0, -1) : line
}

function trimBlank(lines: string[]): string[] {
  let start = 0
  let end = lines.length
  while (start < end && lines[start].trim() === '') start++
  while (end > start && lines[end - 1].trim() === '') end--
  return lines.slice(start, end)
}

function extractMath(content: string): MathParts {
  const lines = content.split('\n').map(splitLine)
  const firstRaw = lines[0] ?? ''
  const listMatch = /^\s*(?:[-*+]|\d+[.)])\s+/.exec(firstRaw)
  const opening = listMatch ? firstRaw.slice(listMatch[0].length) : firstRaw.trimStart()
  const marker = listMatch ? listMatch[0].trim() : undefined
  const fence = /^ {0,3}(`{3,}|~{3,})/.exec(opening)
  if (fence) {
    const body = lines.slice(1)
    const closing = new RegExp(`^ {0,3}${fence[1][0]}{${fence[1].length},}\\s*$`)
    if (body.length > 0 && closing.test(body[body.length - 1])) body.pop()
    return { tex: trimBlank(body).join('\n'), openingLength: firstRaw.length, marker }
  }
  const parsed = parseMathBlock(lines, 0, lines.length - 1)
  if (parsed) return { tex: parsed.tex, openingLength: firstRaw.length, marker: parsed.marker }
  return { tex: trimBlank(lines).join('\n'), openingLength: firstRaw.length, marker }
}

class MathBlockWidget extends WidgetType {
  constructor(
    private readonly descriptor: BlockDescriptor,
    private readonly parts: MathParts
  ) {
    super()
  }

  eq(other: WidgetType): boolean {
    return (
      other instanceof MathBlockWidget &&
      other.descriptor.content === this.descriptor.content &&
      other.descriptor.from === this.descriptor.from &&
      other.descriptor.to === this.descriptor.to
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const root = document.createElement('div')
    root.className = 'cm-block cm-math-block'

    const toolbar = document.createElement('div')
    toolbar.className = 'cm-block-toolbar'
    const toolbarEdit = document.createElement('button')
    toolbarEdit.type = 'button'
    toolbarEdit.className = 'cm-block-action cm-math-edit'
    applyIconButton(toolbarEdit, 'bi-code-slash', '编辑源码')
    toolbarEdit.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.edit(view)
    })
    toolbar.appendChild(toolbarEdit)

    const body = document.createElement('div')
    body.className = 'cm-math-body'
    body.addEventListener('click', () => this.edit(view))

    body.textContent = this.parts.tex
    renderKatexDeferred(this.parts.tex, true, 'html', (rendered) => {
      if (rendered.error) {
        body.textContent = ''
        body.appendChild(this.errorCard('公式渲染失败', view))
      } else {
        body.innerHTML = rendered.html
      }
      requestMathMeasure(view)
    })

    if (this.parts.marker) {
      const row = document.createElement('div')
      row.className = 'cm-math-list-row'
      const marker = document.createElement('span')
      marker.className = 'cm-math-list-marker'
      marker.textContent = this.parts.marker
      row.append(marker, body)
      root.append(toolbar, row)
    } else {
      root.append(toolbar, body)
    }
    return root
  }

  ignoreEvent(): boolean {
    return true
  }

  get estimatedHeight(): number {
    return 84
  }

  private edit(view: EditorView): void {
    editBlock(view, this.descriptor, this.descriptor.from + this.parts.openingLength + 1)
  }

  private errorCard(message: string, view: EditorView): HTMLElement {
    const card = document.createElement('div')
    card.className = 'cm-math-error'
    const text = document.createElement('div')
    text.className = 'cm-math-error-message'
    text.textContent = message
    const source = document.createElement('pre')
    source.className = 'cm-math-error-source'
    source.textContent = this.parts.tex
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'cm-block-action cm-math-edit'
    applyIconButton(button, 'bi-code-slash', '编辑源码')
    button.addEventListener('click', (event) => {
      event.preventDefault()
      event.stopPropagation()
      this.edit(view)
    })
    card.append(text, source, button)
    return card
  }
}

export const createMathWidget: BlockWidgetFactory = (descriptor) =>
  new MathBlockWidget(descriptor, extractMath(descriptor.content))
