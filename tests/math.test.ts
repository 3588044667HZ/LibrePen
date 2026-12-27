import { describe, expect, it } from 'vitest'
import { findInlineMath, parseMathBlock } from '../src/shared/math'
import { renderKatex } from '../src/renderer/src/editor/mathRenderSync'
import { renderKatexAsync } from '../src/renderer/src/editor/mathRender'

describe('math parsing', () => {
  it('parses single-line display math', () => {
    expect(parseMathBlock(['$$x^2 + 1$$'], 0, 0)).toMatchObject({
      startLine: 0,
      endLine: 0,
      tex: 'x^2 + 1',
      delimiter: '$$'
    })
  })

  it('parses display math with content on the opening and closing lines', () => {
    const lines = ['$$\\begin{cases}', 'x=1', '\\end{cases}$$']
    expect(parseMathBlock(lines, 0, lines.length - 1)).toMatchObject({
      startLine: 0,
      endLine: 2,
      tex: '\\begin{cases}\nx=1\n\\end{cases}'
    })
  })

  it('parses math blocks nested in ordered and unordered list items', () => {
    const ordered = ['2. \\[', '\\alpha=1', '   \\]']
    expect(parseMathBlock(ordered, 0, ordered.length - 1)).toMatchObject({
      endLine: 2,
      tex: '\\alpha=1',
      marker: '2.'
    })
    const nested = ['   - \\[', '   x=1', '   \\]']
    expect(parseMathBlock(nested, 0, nested.length - 1)).toMatchObject({
      endLine: 2,
      marker: '-'
    })
  })

  it('keeps inline formulas ordered and includes display dollar syntax', () => {
    const matches = findInlineMath(String.raw`a $$x$$ b \(y\) c \[z\]`)
    expect(matches.map((match) => [match.tex, match.display])).toEqual([
      ['x', true],
      ['y', false],
      ['z', true]
    ])
  })

  it('renders valid formulas and reports invalid formulas', () => {
    expect(renderKatex('x^2', false).error).toBe(false)
    expect(renderKatex('x^2', false).html).toContain('katex')
    expect(renderKatex('\\notacommand{', true).error).toBe(true)
  })

  it('renders formulas through the dynamic katex loader', async () => {
    const rendered = await renderKatexAsync('a^2 + b^2', false)
    expect(rendered.error).toBe(false)
    expect(rendered.html).toContain('katex')
  })
})
