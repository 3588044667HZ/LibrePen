export type MathRenderOutput = 'html' | 'mathml'

export interface MathRenderResult {
  html: string
  error: boolean
}

type KatexModule = typeof import('katex').default

const CACHE_LIMIT = 512
const DEFERRED_BUDGET_MS = 4
const DEFERRED_IDLE_TIMEOUT_MS = 120
const renderCache = new Map<string, MathRenderResult>()
const deferredQueue: DeferredMathJob[] = []
let deferredScheduled = false
let katexModule: KatexModule | null = null
let katexPromise: Promise<KatexModule | null> | null = null
const measureViews = new Set<MathMeasureTarget>()
let measureScheduled = false

interface DeferredMathJob {
  tex: string
  display: boolean
  output: MathRenderOutput
  apply: (result: MathRenderResult) => void
}

export interface MathMeasureTarget {
  readonly dom: { readonly isConnected: boolean }
  requestMeasure(): void
}

const idleScope = globalThis as typeof globalThis & {
  requestIdleCallback?: (callback: () => void, options?: { timeout?: number }) => number
  requestAnimationFrame?: (callback: () => void) => number
}

function cacheKey(tex: string, display: boolean, output: MathRenderOutput): string {
  return `${output}\u0000${display ? '1' : '0'}\u0000${tex}`
}

function storeResult(key: string, result: MathRenderResult): MathRenderResult {
  if (renderCache.size >= CACHE_LIMIT) {
    const first = renderCache.keys().next()
    if (!first.done) renderCache.delete(first.value)
  }
  renderCache.set(key, result)
  return result
}

function renderWith(
  module: KatexModule,
  tex: string,
  display: boolean,
  output: MathRenderOutput
): MathRenderResult {
  try {
    const html = module.renderToString(tex, {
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

function loadKatex(): Promise<KatexModule | null> {
  if (katexModule) return Promise.resolve(katexModule)
  if (!katexPromise) {
    katexPromise = import('katex')
      .then((module) => {
        katexModule = module.default
        return katexModule
      })
      .catch(() => null)
  }
  return katexPromise
}

export async function renderKatexAsync(
  tex: string,
  display: boolean,
  output: MathRenderOutput = 'html'
): Promise<MathRenderResult> {
  const key = cacheKey(tex, display, output)
  const cached = renderCache.get(key)
  if (cached) return cached
  const module = await loadKatex()
  if (!module) return { html: '', error: true }
  return storeResult(key, renderWith(module, tex, display, output))
}

function flushDeferred(): void {
  if (deferredQueue.length === 0) return
  if (!katexModule) {
    void loadKatex().then(() => {
      if (!deferredScheduled) scheduleDeferred()
    })
    return
  }
  const module = katexModule
  const start = performance.now()
  while (deferredQueue.length > 0 && performance.now() - start < DEFERRED_BUDGET_MS) {
    const job = deferredQueue.shift()
    if (!job) continue
    const key = cacheKey(job.tex, job.display, job.output)
    const result = renderCache.get(key) ?? storeResult(key, renderWith(module, job.tex, job.display, job.output))
    job.apply(result)
  }
  if (deferredQueue.length > 0) scheduleDeferred()
}

function scheduleDeferred(): void {
  if (deferredScheduled) return
  deferredScheduled = true
  const run = (): void => {
    deferredScheduled = false
    flushDeferred()
  }
  if (typeof idleScope.requestIdleCallback === 'function') {
    idleScope.requestIdleCallback(run, { timeout: DEFERRED_IDLE_TIMEOUT_MS })
  } else {
    setTimeout(run, 0)
  }
}

export function renderKatexDeferred(
  tex: string,
  display: boolean,
  output: MathRenderOutput,
  apply: (result: MathRenderResult) => void
): void {
  const key = cacheKey(tex, display, output)
  const cached = renderCache.get(key)
  if (cached) {
    apply(cached)
    return
  }
  deferredQueue.push({ tex, display, output, apply })
  scheduleDeferred()
}

export function requestMathMeasure(view: MathMeasureTarget): void {
  measureViews.add(view)
  if (measureScheduled) return
  measureScheduled = true
  const flush = (): void => {
    measureScheduled = false
    const targets = Array.from(measureViews)
    measureViews.clear()
    for (const target of targets) {
      if (target.dom.isConnected) target.requestMeasure()
    }
  }
  if (typeof idleScope.requestAnimationFrame === 'function') {
    idleScope.requestAnimationFrame(flush)
  } else {
    setTimeout(flush, 0)
  }
}
