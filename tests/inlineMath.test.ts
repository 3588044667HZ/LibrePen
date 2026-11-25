import { describe, expect, it } from 'vitest'
import { findInlineMath } from '../src/renderer/src/editor/inlineMath'

describe('inline math ranges', () => {
  it('finds dollar, parenthesis and bracket delimiters', () => {
    expect(findInlineMath(String.raw`a $x^2$ b`)[0]).toMatchObject({ from: 2, to: 7, tex: 'x^2', display: false })
    expect(findInlineMath(String.raw`a \(y_1\) b`)[0]).toMatchObject({ from: 2, to: 9, tex: String.raw`y_1`, display: false })
    expect(findInlineMath(String.raw`a \[z\] b`)[0]).toMatchObject({ from: 2, to: 7, tex: 'z', display: true })
  })

  it('keeps formulas with emphasis characters intact', () => {
    const matches = findInlineMath(String.raw`沿 \(-\nabla f(x^*)\) 下降，且 \(x^*\) 是极小点`)
    expect(matches.map((match) => match.tex)).toEqual([
      String.raw`-\nabla f(x^*)`,
      String.raw`x^*`
    ])
  })

  it('ignores escaped delimiters', () => {
    expect(findInlineMath(String.raw`literal \\(x\\)`)).toEqual([])
  })
})
