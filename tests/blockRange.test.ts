import { describe, expect, it } from 'vitest'
import { EditorState } from '@codemirror/state'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { findBlockAt, getBlockDescriptors } from '../src/renderer/src/editor/blocks/blockState'

function createState(doc: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [markdown({ base: markdownLanguage, codeLanguages: [] })]
  })
}

describe('range-scoped block descriptors', () => {
  it('only returns blocks overlapping the requested range', () => {
    const doc = ['intro', '', '```js', 'const value = 1', '```', '', 'tail'].join('\n')
    const state = createState(doc)

    expect(getBlockDescriptors(state, { from: 0, to: 4 })).toEqual([])
    const blocks = getBlockDescriptors(state, { from: 0, to: doc.length })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].kind).toBe('code')
  })

  it('finds code and table blocks containing an arbitrary position', () => {
    const doc = [
      'intro',
      '',
      '```ts',
      'const answer = 42',
      '```',
      '',
      '| a | b |',
      '| - | - |',
      '| 1 | 2 |',
      '',
      'tail'
    ].join('\n')
    const state = createState(doc)

    expect(findBlockAt(state, doc.indexOf('answer'))?.kind).toBe('code')
    expect(findBlockAt(state, doc.indexOf('| 1 | 2 |'))?.kind).toBe('table')
    expect(findBlockAt(state, doc.indexOf('intro'))).toBeNull()
  })

  it('detects a math block that starts before the requested range', () => {
    const doc = ['$$', 'a^2 + b^2 = c^2', '$$', '', 'after'].join('\n')
    const state = createState(doc)
    const pos = doc.indexOf('a^2')

    const blocks = getBlockDescriptors(state, { from: pos, to: pos + 1 })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].kind).toBe('math')
    expect(blocks[0].from).toBe(0)
  })

  it('keeps a blank-line fenced code block intact when the range ends inside it', () => {
    const doc = ['intro', '', '```powershell', 'line one', '', 'line two', '```', '', 'tail'].join(
      '\n'
    )
    const state = createState(doc)
    const from = doc.indexOf('line one')
    const to = doc.indexOf('line two')

    const blocks = getBlockDescriptors(state, { from, to })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].kind).toBe('code')
    expect(blocks[0].content).toContain('line two')
    expect(blocks[0].content.endsWith('```')).toBe(true)
  })

  it('includes fenced code blocks nested in ordered list items', () => {
    const doc = [
      '1. 启动服务端：',
      '   ```powershell',
      '   Write-Host "hello"',
      '   ```',
      '2. 下一项'
    ].join('\n')
    const state = createState(doc)

    const blocks = getBlockDescriptors(state, { from: 0, to: doc.length })
    const code = blocks.find((block) => block.kind === 'code')
    expect(code).toBeDefined()
    expect(code?.content).toContain('Write-Host "hello"')
  })

  it('includes fenced code blocks inside blockquotes', () => {
    const doc = ['> ```powershell', '> Write-Host "quoted"', '> ```'].join('\n')
    const state = createState(doc)

    const blocks = getBlockDescriptors(state, { from: 0, to: doc.length })
    expect(blocks).toHaveLength(1)
    expect(blocks[0].kind).toBe('code')
    expect(blocks[0].content).toContain('Write-Host "quoted"')
  })
})
