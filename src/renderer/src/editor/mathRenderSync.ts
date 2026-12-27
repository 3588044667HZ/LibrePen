import katex from 'katex'
import type { MathRenderOutput, MathRenderResult } from './mathRender'

export function renderKatex(
  tex: string,
  display: boolean,
  output: MathRenderOutput = 'html'
): MathRenderResult {
  try {
    const html = katex.renderToString(tex, {
      displayMode: display,
      throwOnError: false,
      output,
      strict: false
    })
    return { html, error: html.includes('katex-error') }
  } catch {
    return { html: '', error: true }
  }
}
