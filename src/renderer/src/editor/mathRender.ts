import katex from 'katex'

export type MathRenderOutput = 'html' | 'mathml'

export interface MathRenderResult {
  html: string
  error: boolean
}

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
