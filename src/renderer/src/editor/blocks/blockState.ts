import { StateEffect, StateField, type EditorState, type Extension, type Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import type {
  BlockDescriptor,
  BlockKind,
  BlockRenderContext,
  BlockWidgetFactory
} from './types'
import { parseMathBlock } from '@shared/math'
import { isFenceClosing, parseFenceOpening } from './fence'

export interface BlockLayer {
  extension: Extension
  descriptors: (state: EditorState) => BlockDescriptor[]
  rendered: (state: EditorState) => BlockDescriptor[]
}

export interface BlockRange {
  from: number
  to: number
}

interface EditRange {
  from: number
  to: number
}

interface SyntaxNodeLike {
  name: string
  from: number
  to: number
  parent: SyntaxNodeLike | null
  firstChild: SyntaxNodeLike | null
  nextSibling: SyntaxNodeLike | null
}

interface LayerValue {
  range: BlockRange
  descriptors: BlockDescriptor[]
  rendered: BlockDescriptor[]
  decorations: DecorationSet
}

const SYNTAX_TIMEOUT_MS = 8
const MATH_LOOKAHEAD_CHARS = 4000
const MATH_LOOKBEHIND_LINES = 500
export const INITIAL_BLOCK_RANGE_CHARS = 4000
const BLOCK_RANGE_BUFFER_CHARS = 4000

export const setBlockEdit = StateEffect.define<EditRange | null>()

export const setBlockViewport = StateEffect.define<BlockRange>()

export const blockEditField = StateField.define<EditRange | null>({
  create: () => null,
  update(value, transaction) {
    const effect = transaction.effects.find((item) => item.is(setBlockEdit))
    const next = effect ? effect.value : value
    if (!next) return null
    const from = transaction.changes.mapPos(next.from, -1)
    const to = transaction.changes.mapPos(next.to, 1)
    if (from >= to) return null
    const selection = transaction.state.selection
    const inside = selection.ranges.some((range) => range.from <= to && range.to >= from)
    return inside ? { from, to } : null
  }
})

export function createBlockLayer(
  context: BlockRenderContext,
  factories: Record<BlockKind, BlockWidgetFactory>
): BlockLayer {
  const field = StateField.define<LayerValue>({
    create(state) {
      return buildLayer(state, null, context, factories, {
        from: 0,
        to: Math.min(state.doc.length, INITIAL_BLOCK_RANGE_CHARS)
      })
    },
    update(value, transaction) {
      const viewport = transaction.effects.find((item) => item.is(setBlockViewport))
      const editing = transaction.state.field(blockEditField, false) ?? null
      const previous = transaction.startState.field(blockEditField, false) ?? null
      const syntaxChanged = syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
      let range = value.range
      if (viewport) {
        range = viewport.value
      } else if (transaction.docChanged) {
        range = {
          from: transaction.changes.mapPos(range.from, -1),
          to: transaction.changes.mapPos(range.to, 1)
        }
      }
      if (
        viewport ||
        transaction.docChanged ||
        editing !== previous ||
        syntaxChanged
      ) {
        return buildLayer(transaction.state, editing, context, factories, range)
      }
      return value
    }
  })

  const viewportPlugin = ViewPlugin.fromClass(
    class {
      private destroyed = false
      private scheduled = false

      constructor(view: EditorView) {
        this.schedule(view)
      }

      update(update: ViewUpdate): void {
        if (update.viewportChanged) this.schedule(update.view)
      }

      destroy(): void {
        this.destroyed = true
      }

      private schedule(view: EditorView): void {
        if (this.scheduled || this.destroyed) return
        this.scheduled = true
        queueMicrotask(() => {
          this.scheduled = false
          if (this.destroyed) return
          const from = view.viewport.from
          const to = view.viewport.to
          const current = view.state.field(field, false)
          if (current && from >= current.range.from && to <= current.range.to) return
          view.dispatch({
            effects: setBlockViewport.of({
              from: Math.max(0, from - 1000),
              to: Math.min(view.state.doc.length, to + BLOCK_RANGE_BUFFER_CHARS)
            })
          })
        })
      }
    }
  )

  return {
    extension: [
      blockEditField,
      viewportPlugin,
      field,
      EditorView.decorations.from(field, (value) => value.decorations)
    ],
    descriptors: (state) => state.field(field, false)?.descriptors ?? [],
    rendered: (state) => state.field(field, false)?.rendered ?? []
  }
}

export function getBlockDescriptors(
  state: EditorState,
  range: BlockRange = { from: 0, to: state.doc.length }
): BlockDescriptor[] {
  return collectBlocks(state, range)
}

export function findBlockAt(state: EditorState, position: number): BlockDescriptor | null {
  const pos = Math.max(0, Math.min(position, state.doc.length))
  const blocks = getBlockDescriptors(state, {
    from: pos,
    to: Math.min(state.doc.length, pos + 1)
  })
  return blocks.find((block) => pos >= block.from && pos <= block.to) ?? null
}

export function editBlock(
  view: EditorView,
  descriptor: BlockDescriptor,
  anchor = descriptor.from
): void {
  const pos = Math.min(descriptor.to, Math.max(descriptor.from, anchor))
  view.dispatch({
    effects: setBlockEdit.of({ from: descriptor.from, to: descriptor.to }),
    selection: { anchor: pos },
    scrollIntoView: true
  })
  view.focus()
}

function buildLayer(
  state: EditorState,
  editing: EditRange | null,
  context: BlockRenderContext,
  factories: Record<BlockKind, BlockWidgetFactory>,
  range: BlockRange
): LayerValue {
  const descriptors = getBlockDescriptors(state, range)
  const rendered: BlockDescriptor[] = []
  const decorations: Range<Decoration>[] = []
  for (const descriptor of descriptors) {
    if (editing && descriptor.from < editing.to && descriptor.to > editing.from) continue
    rendered.push(descriptor)
    const widget = factories[descriptor.kind](descriptor, context)
    decorations.push(
      Decoration.replace({ widget, block: true }).range(descriptor.from, descriptor.to)
    )
  }
  return {
    range,
    descriptors,
    rendered,
    decorations: Decoration.set(decorations, true)
  }
}

function collectBlocks(state: EditorState, range: BlockRange): BlockDescriptor[] {
  const doc = state.doc
  const blocks: BlockDescriptor[] = []
  const excluded: BlockRange[] = []
  const from = Math.max(0, Math.min(range.from, doc.length))
  const to = Math.max(from, Math.min(range.to, doc.length))

  const frontMatter = detectFrontMatter(state)
  if (frontMatter) {
    excluded.push(frontMatter)
    if (frontMatter.to >= from && frontMatter.from <= to) {
      blocks.push({
        kind: 'frontmatter',
        from: frontMatter.from,
        to: frontMatter.to,
        content: doc.sliceString(frontMatter.from, frontMatter.to)
      })
    }
  }

  const isExcluded = (blockFrom: number, blockTo: number): boolean =>
    excluded.some((item) => blockFrom < item.to && blockTo > item.from)

  const addTreeBlock = (node: SyntaxNodeLike): boolean => {
    if (node.name === 'Document') return true
    if (frontMatter && node.from < frontMatter.to && node.to > frontMatter.from) return false

    const parentName = node.parent?.name
    if (node.name === 'FencedCode') {
      if (
        parentName &&
        parentName !== 'Document' &&
        parentName !== 'ListItem' &&
        parentName !== 'Blockquote'
      ) {
        return false
      }
      const blockFrom = doc.lineAt(node.from).from
      const blockTo = fencedCodeEnd(state, node)
      if (isExcluded(blockFrom, blockTo)) return false
      const info = codeInfo(state, node)
      const kind: BlockKind =
        info.split(/\s+/)[0] === 'mermaid'
          ? 'mermaid'
          : info.split(/\s+/)[0] === 'math'
            ? 'math'
            : 'code'
      if (blockTo >= from && blockFrom <= to) {
        blocks.push({
          kind,
          from: blockFrom,
          to: blockTo,
          content: doc.sliceString(blockFrom, blockTo),
          info
        })
        excluded.push({ from: blockFrom, to: blockTo })
      }
      return false
    }
    if (node.name === 'HTMLBlock') {
      if (parentName && parentName !== 'Document') return false
      const blockFrom = doc.lineAt(node.from).from
      const blockTo = doc.lineAt(node.to).to
      if (isExcluded(blockFrom, blockTo)) return false
      if (blockTo >= from && blockFrom <= to) {
        blocks.push({ kind: 'html', from: blockFrom, to: blockTo, content: doc.sliceString(blockFrom, blockTo) })
        excluded.push({ from: blockFrom, to: blockTo })
      }
      return false
    }
    if (node.name === 'Table') {
      if (parentName && parentName !== 'Document') return false
      const blockFrom = doc.lineAt(node.from).from
      const blockTo = doc.lineAt(node.to).to
      if (isExcluded(blockFrom, blockTo)) return false
      if (blockTo >= from && blockFrom <= to) {
        blocks.push({ kind: 'table', from: blockFrom, to: blockTo, content: doc.sliceString(blockFrom, blockTo) })
        excluded.push({ from: blockFrom, to: blockTo })
      }
      return false
    }
    return true
  }

  if (doc.length > 0) {
    const parseTo = Math.min(doc.length, to + MATH_LOOKAHEAD_CHARS)
    const tree = ensureSyntaxTree(state, parseTo, SYNTAX_TIMEOUT_MS) ?? syntaxTree(state)
    const startNode = tree.resolveInner(from, 1)
    for (let node: SyntaxNodeLike | null = startNode; node; node = node.parent) {
      if (!addTreeBlock(node)) break
    }
    tree.iterate({
      from,
      to,
      enter: (node) => {
        if (isExcluded(node.from, node.to)) return false
        return addTreeBlock(node.node as unknown as SyntaxNodeLike)
      }
    })
  }

  if (doc.length > 0 && to > 0) {
    const scanEnd = Math.min(doc.length, to + MATH_LOOKAHEAD_CHARS)
    const firstLine = Math.max(1, doc.lineAt(from).number - MATH_LOOKBEHIND_LINES)
    const lastLine = doc.lineAt(scanEnd).number
    const lineCount = lastLine - firstLine + 1
    const lines = new Array<string>(lineCount)
    for (let index = 0; index < lineCount; index++) {
      lines[index] = doc.line(firstLine + index).text
    }

    for (let index = 0; index < lineCount; index++) {
      const line = doc.line(firstLine + index)
      if (excluded.some((item) => line.from >= item.from && line.from < item.to)) continue
      if (frontMatter && line.from >= frontMatter.from && line.from < frontMatter.to) continue
      const text = line.text
      if (text.includes('$$') || text.includes('\\[')) {
        const math = parseMathBlock(lines, index, lineCount - 1)
        if (math) {
          const blockFrom = doc.line(firstLine + math.startLine).from
          const blockTo = doc.line(firstLine + math.endLine).to
          if (blockTo >= from && blockFrom <= to) {
            blocks.push({
              kind: 'math',
              from: blockFrom,
              to: blockTo,
              content: doc.sliceString(blockFrom, blockTo)
            })
            excluded.push({ from: blockFrom, to: blockTo })
          }
          index = math.endLine
          continue
        }
      }
      if (/^\s{0,3}\[toc\]\s*$/i.test(text) && line.to >= from && line.from <= to) {
        blocks.push({ kind: 'toc', from: line.from, to: line.to, content: text })
        excluded.push({ from: line.from, to: line.to })
      }
    }
  }

  blocks.sort((a, b) => a.from - b.from || a.to - b.to)
  return blocks
}

function detectFrontMatter(state: EditorState): { from: number; to: number } | null {
  const text = state.doc.sliceString(0, Math.min(state.doc.length, 20000))
  const match = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text)
  if (!match) return null
  const raw = match[0]
  const trimmed = raw.endsWith('\r\n')
    ? raw.length - 2
    : raw.endsWith('\n')
      ? raw.length - 1
      : raw.length
  return { from: 0, to: trimmed }
}

function fencedCodeEnd(state: EditorState, node: SyntaxNodeLike): number {
  const doc = state.doc
  const opening = doc.lineAt(node.from)
  const parsed = parseFenceOpening(opening.text)
  if (!parsed) return doc.lineAt(node.to).to
  for (let number = opening.number + 1; number <= doc.lines; number++) {
    const line = doc.line(number)
    if (isFenceClosing(line.text, parsed.prefix, parsed.marker)) return line.to
  }
  return doc.lineAt(node.to).to
}

function codeInfo(state: EditorState, node: SyntaxNodeLike): string {
  let child = node.firstChild
  while (child) {
    if (child.name === 'CodeInfo') return state.doc.sliceString(child.from, child.to).trim()
    child = child.nextSibling
  }
  return ''
}
