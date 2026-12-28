// D2 preview pane: debounces renders, drops stale answers, follows the Orca theme.
// Toolbar: zoom out/in, Fit (whole diagram in pane, aspect kept), 1:1 (natural D2 size).
// Mouse wheel zooms around the pointer; dragging pans when the diagram overflows.
export type Preview = {
  /** Queues a render; `immediate` skips the debounce (first paint, outside write). */
  set(text: string, immediate?: boolean): void
  dispose(): void
}

const style = document.createElement('style')
style.textContent = `
  .d2-shell { display: flex; flex-direction: column; height: 100vh; background: var(--orca-background, transparent); color: var(--orca-foreground); }
  .d2-toolbar { display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-bottom: 1px solid var(--orca-border, rgba(128,128,128,0.35)); font: 12px ui-monospace, monospace; }
  .d2-toolbar button, .d2-loc-head button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--orca-border, rgba(128,128,128,0.4)); border-radius: 4px; padding: 1px 8px; cursor: pointer; }
  .d2-toolbar button:hover, .d2-loc-head button:hover { background: rgba(128,128,128,0.18); }
  .d2-toolbar button:focus-visible, .d2-loc-head button:focus-visible { outline: 2px solid var(--orca-ring, var(--orca-primary, #7c3aed)); outline-offset: 1px; }
  .d2-loc-head button { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; }
  .d2-loc-head button:disabled { opacity: 0.4; cursor: default; }
  .d2-zoom { min-width: 48px; text-align: center; }
  .d2-pane { box-sizing: border-box; flex: 1; min-height: 0; overflow: auto; padding: 12px; }
  .d2-center { box-sizing: border-box; min-width: 100%; min-height: 100%; display: flex; }
  .d2-canvas { flex: none; margin: auto; cursor: grab; user-select: none; -webkit-user-select: none; }
  .d2-canvas.dragging { cursor: grabbing; }
  .d2-canvas > svg { display: block; width: 100%; height: 100%; }
  .d2-pane .d2-error { margin: 0; color: var(--orca-error, #d33); font: 12px ui-monospace, monospace; white-space: pre-wrap; }
  .d2-canvas [data-loc] { cursor: pointer; }
  .d2-loc { display: none; flex: none; flex-direction: column; max-height: 42vh; background: var(--orca-card, var(--orca-background, Canvas)); color: var(--orca-foreground, CanvasText); border-top: 1px solid var(--orca-border, rgba(128,128,128,0.35)); font: 12px/1.6 var(--orca-font-mono, ui-monospace, monospace); --d2-syn-kw: #7c3aed; --d2-syn-str: #0f766e; --d2-syn-num: #b45309; }
  html.dark .d2-loc { --d2-syn-kw: #cba6f7; --d2-syn-str: #a6e3a1; --d2-syn-num: #fab387; }
  .d2-loc.open { display: flex; }
  .d2-loc-head { display: flex; align-items: center; gap: 8px; min-height: 30px; padding: 4px 10px; border-bottom: 1px solid var(--orca-border, rgba(128,128,128,0.25)); }
  .d2-loc-file { flex: 1; min-width: 0; display: flex; }
  .d2-loc-path { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .d2-loc-lineno { flex: none; color: var(--orca-muted-foreground, var(--orca-foreground)); font-variant-numeric: tabular-nums; }
  .d2-loc-status { flex: none; color: var(--orca-error, var(--orca-destructive, #d33)); }
  .d2-loc-body { flex: 0 1 auto; min-height: 0; overflow: auto; padding: 6px 0 8px; scrollbar-color: var(--orca-border, rgba(128,128,128,0.4)) transparent; scrollbar-width: thin; }
  .d2-loc-code { margin: 0; width: max-content; min-width: 100%; }
  .d2-loc-message { margin: 0; padding: 2px 12px; color: var(--orca-muted-foreground, var(--orca-foreground)); }
  .d2-loc-message.error { color: var(--orca-error, var(--orca-destructive, #d33)); }
  .d2-loc-line { display: grid; grid-template-columns: 4ch 1fr; column-gap: 12px; padding: 0 12px 0 10px; }
  .d2-loc-ln { color: var(--orca-muted-foreground, var(--orca-foreground)); text-align: right; font-variant-numeric: tabular-nums; user-select: none; }
  .d2-loc-src { white-space: pre; }
  .d2-loc-line.target { background: color-mix(in srgb, var(--orca-primary, #7c3aed) 14%, transparent); }
  .d2-loc-line.target .d2-loc-ln { color: var(--orca-primary, var(--orca-foreground)); font-weight: 600; }
  .d2-loc .tok-comment { color: var(--orca-muted-foreground, var(--orca-foreground)); font-style: italic; }
  .d2-loc .tok-string { color: var(--d2-syn-str); }
  .d2-loc .tok-keyword { color: var(--d2-syn-kw); }
  .d2-loc .tok-number { color: var(--d2-syn-num); }
  .d2-loc ::selection { background: color-mix(in srgb, var(--orca-primary, #7c3aed) 35%, transparent); }
`
document.head.append(style)

const ANIMATION_PAD = 24

/** Copies each referenced mask with its region clipped to the element it masks. */
function tightenMasks(svg: SVGSVGElement | null): void {
  if (!svg) return
  const masks = new Map([...svg.querySelectorAll('mask')].map((mask) => [mask.id, mask]))
  let count = 0
  for (const element of svg.querySelectorAll<SVGGraphicsElement>('[mask]')) {
    const ref = /^url\(#(.+)\)$/.exec(element.getAttribute('mask') ?? '')
    const source = ref && masks.get(ref[1])
    if (!source) continue
    const path = element.tagName === 'g' && element.querySelector<SVGPathElement>('path[id$="-path"]')
    let box: DOMRect
    try {
      box = (path || element).getBBox()
    } catch {
      continue
    }
    if (!box.width && !box.height) continue
    const mask = source.cloneNode(true) as SVGMaskElement
    mask.id = `${source.id}-tight-${count++}`
    mask.setAttribute('x', String(box.x - ANIMATION_PAD))
    mask.setAttribute('y', String(box.y - ANIMATION_PAD))
    mask.setAttribute('width', String(box.width + ANIMATION_PAD * 2))
    mask.setAttribute('height', String(box.height + ANIMATION_PAD * 2))
    source.parentNode?.insertBefore(mask, source.nextSibling)
    element.setAttribute('mask', `url(#${mask.id})`)
  }
}

const CODE_TOKEN =
  /(\/\/.*|#.*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b(?:and|async|await|break|case|catch|class|const|continue|def|default|defer|elif|else|enum|export|extends|false|finally|for|from|func|function|go|if|implements|import|in|interface|lambda|let|map|new|None|not|null|or|package|private|protected|public|range|readonly|return|self|static|struct|switch|this|throw|true|try|type|undefined|var|while)\b)|(\b\d+(?:\.\d+)?\b)/g

/** Splits a snippet line into comment/string/keyword/number spans without touching innerHTML. */
function paintSource(text: string): DocumentFragment {
  const frag = document.createDocumentFragment()
  let last = 0
  for (const match of text.matchAll(CODE_TOKEN)) {
    const start = match.index ?? 0
    if (start > last) frag.append(text.slice(last, start))
    const span = document.createElement('span')
    span.className =
      match[1] !== undefined
        ? 'tok-comment'
        : match[2] !== undefined
          ? 'tok-string'
          : match[3] !== undefined
            ? 'tok-keyword'
            : 'tok-number'
    span.textContent = match[0]
    frag.append(span)
    last = start + match[0].length
  }
  if (last < text.length) frag.append(text.slice(last))
  return frag
}

/** A square icon button: 14px Lucide-style strokes, label for assistive tech and tooltip. */
function iconButton(label: string, title: string, paths: readonly string[]): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.title = title
  button.setAttribute('aria-label', label)
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '14')
  svg.setAttribute('height', '14')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.75')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('aria-hidden', 'true')
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  button.append(svg)
  return button
}

function sourceRow(line: number, text: string, target: boolean): HTMLElement {
  const row = document.createElement('span')
  row.className = target ? 'd2-loc-line target' : 'd2-loc-line'
  const number = document.createElement('span')
  number.className = 'd2-loc-ln'
  number.textContent = String(line)
  const source = document.createElement('span')
  source.className = 'd2-loc-src'
  source.append(paintSource(text))
  row.append(number, source)
  return row
}

export function createPreview(target: HTMLElement): Preview {
  target.classList.add('d2-shell')

  const toolbar = document.createElement('div')
  toolbar.className = 'd2-toolbar'
  const button = (text: string, title: string, onclick: () => void) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = text
    b.title = title
    b.addEventListener('click', onclick)
    toolbar.append(b)
  }
  const zoomLabel = document.createElement('span')
  zoomLabel.className = 'd2-zoom'

  const viewport = document.createElement('div')
  viewport.className = 'd2-pane'
  // Source snippet panel for `link: "loc:<path>:<line>"` clicks.
  const locPanel = document.createElement('div')
  locPanel.className = 'd2-loc'
  const locHead = document.createElement('div')
  locHead.className = 'd2-loc-head'
  locPanel.setAttribute('role', 'region')
  locPanel.setAttribute('aria-label', 'Source snippet')
  const locFile = document.createElement('span')
  locFile.className = 'd2-loc-file'
  const locPath = document.createElement('span')
  locPath.className = 'd2-loc-path'
  const locLineNo = document.createElement('span')
  locLineNo.className = 'd2-loc-lineno'
  locFile.append(locPath, locLineNo)
  const locStatus = document.createElement('span')
  locStatus.className = 'd2-loc-status'
  const locOpen = iconButton(
    'Open in editor',
    'Opens the file at its top: Orca has no open-at-line call',
    ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6']
  )
  const locClose = iconButton('Close source snippet', 'Close source snippet', ['M18 6 6 18', 'm6 6 12 12'])
  locHead.append(locFile, locStatus, locOpen, locClose)
  const locBody = document.createElement('div')
  locBody.className = 'd2-loc-body'
  const locCode = document.createElement('pre')
  locCode.className = 'd2-loc-code'
  const locMessage = document.createElement('p')
  locMessage.className = 'd2-loc-message'
  locBody.append(locCode, locMessage)
  locPanel.append(locHead, locBody)
  target.replaceChildren(toolbar, viewport, locPanel)

  let text = ''
  let seq = 0
  let timer: number | undefined
  let wrap: HTMLDivElement | undefined
  let canvas: HTMLDivElement | undefined
  let naturalWidth = 0
  let naturalHeight = 0
  let zoom = 1
  let fitMode = true
  let locSeq = 0
  let locTarget: { workspaceId: string; path: string } | undefined

  const showMessage = (message: string, error: boolean) => {
    locMessage.textContent = message
    locMessage.classList.toggle('error', error)
    locMessage.hidden = false
    locCode.hidden = true
  }
  const closeLoc = () => {
    locSeq++
    locTarget = undefined
    locPanel.classList.remove('open')
  }
  const showLoc = async (loc: string) => {
    const mine = ++locSeq
    locTarget = undefined
    locOpen.disabled = true
    locStatus.textContent = ''
    locPath.textContent = loc.replace(/^loc:/, '')
    locLineNo.textContent = ''
    locCode.replaceChildren()
    locPanel.classList.add('open')
    showMessage('Reading source…', false)
    const result = await orca.plugin
      .request('d2.loc', { loc })
      .catch((err: Error) => ({ error: err.message }))
    if (mine !== locSeq) return
    if ('error' in result) {
      showMessage(result.error, true)
      return
    }
    locTarget = { workspaceId: result.workspaceId, path: result.path }
    locOpen.disabled = false
    locPath.textContent = result.path
    locLineNo.textContent = `:${result.line}`
    locMessage.hidden = true
    locCode.hidden = false
    locCode.replaceChildren(
      ...result.lines.map((text, i) =>
        sourceRow(result.start + i, text, result.start + i === result.line)
      )
    )
    locCode.querySelector('.target')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  locOpen.addEventListener('click', async () => {
    if (!locTarget) return
    locStatus.textContent = ''
    const result = await orca.plugin
      .request('d2.open', locTarget)
      .catch((err: Error) => ({ error: err.message }))
    if ('error' in result) locStatus.textContent = result.error
  })
  locClose.addEventListener('click', closeLoc)

  const clampZoom = (value: number) => Math.min(8, Math.max(0.1, value))
  const fitZoom = () => {
    const width = Math.max(1, viewport.clientWidth - 24)
    const height = Math.max(1, viewport.clientHeight - 24)
    return clampZoom(Math.min(width / naturalWidth, height / naturalHeight))
  }
  const layout = () => {
    zoomLabel.textContent = `${Math.round(zoom * 100)}%`
    if (!canvas) return
    canvas.style.width = `${naturalWidth * zoom}px`
    canvas.style.height = `${naturalHeight * zoom}px`
  }
  const setFit = () => {
    if (!naturalWidth || !naturalHeight) return
    fitMode = true
    zoom = fitZoom()
    layout()
    viewport.scrollTo(0, 0)
  }
  const setActualSize = () => {
    fitMode = false
    zoom = 1
    layout()
  }

  button('−', 'Zoom out', () => {
    fitMode = false
    zoom = clampZoom(zoom / 1.25)
    layout()
  })
  toolbar.append(zoomLabel)
  button('+', 'Zoom in', () => {
    fitMode = false
    zoom = clampZoom(zoom * 1.25)
    layout()
  })
  button('Fit', 'Fit diagram to pane', setFit)
  button('1:1', 'Actual D2 size', setActualSize)

  const draw = async (source: string) => {
    const mine = ++seq
    const theme = document.documentElement.classList.contains('dark') ? 'dark' : 'light'
    const result = await orca.plugin.request('d2.render', { text: source, theme }).catch((err: Error) => ({ error: err.message }))
    if (mine !== seq) return
    if ('svg' in result) {
      const viewBox = /viewBox="[\d.-]+ [\d.-]+ ([\d.-]+) ([\d.-]+)"/.exec(result.svg)
      const width = viewBox ? Number(viewBox[1]) : 0
      const height = viewBox ? Number(viewBox[2]) : 0
      const first = !canvas
      if (width > 0 && height > 0) {
        naturalWidth = width
        naturalHeight = height
      }
      if (!canvas) {
        wrap = document.createElement('div')
        wrap.className = 'd2-center'
        canvas = document.createElement('div')
        canvas.className = 'd2-canvas'
        wrap.append(canvas)
        viewport.replaceChildren(wrap)
      }
      // Keep the diagram's aspect ratio; the canvas box scales it, not its contents.
      canvas.innerHTML = result.svg.replace(
        'preserveAspectRatio="xMinYMin meet"',
        'preserveAspectRatio="xMidYMid meet"'
      )
      // D2's masks cover the whole diagram. Applied to one connection, Chromium
      // rasters that mask at the full zoomed diagram size every animation frame,
      // which flickers once the result passes the GPU texture limit.
      tightenMasks(canvas.querySelector('svg'))
      // D2 decorates every link with an unclickable 32px badge outside the <a>;
      // our click handler already covers the linked node/edge itself.
      canvas.querySelectorAll('g.appendix-icon').forEach((icon) => icon.remove())
      // Drop the hrefs so the frame shell cannot swallow the click as navigation;
      // the location moves to data-loc where our delegated click handler reads it.
      for (const link of canvas.querySelectorAll<SVGAElement>('a[href^="loc:"]')) {
        const loc = link.getAttribute('href') ?? ''
        link.removeAttribute('href')
        link.removeAttribute('xlink:href')
        link.setAttribute('data-loc', loc)
      }
      if (first) setFit()
      else layout()
    } else {
      wrap = undefined
      canvas = undefined
      const pre = document.createElement('pre')
      pre.className = 'd2-error'
      pre.textContent = result.error
      viewport.replaceChildren(pre)
    }
  }

  const set = (next: string, immediate = false) => {
    if (next !== text) closeLoc()
    text = next
    clearTimeout(timer)
    if (immediate) void draw(text)
    else timer = setTimeout(() => void draw(text), 250)
  }

  const onWheel = (event: WheelEvent) => {
    if (!canvas) return
    event.preventDefault()
    const rect = viewport.getBoundingClientRect()
    const px = event.clientX - rect.left + viewport.scrollLeft
    const py = event.clientY - rect.top + viewport.scrollTop
    const fx = viewport.scrollWidth ? px / viewport.scrollWidth : 0.5
    const fy = viewport.scrollHeight ? py / viewport.scrollHeight : 0.5
    fitMode = false
    zoom = clampZoom(zoom * Math.exp(-event.deltaY * 0.0015))
    layout()
    viewport.scrollLeft = fx * viewport.scrollWidth - (event.clientX - rect.left)
    viewport.scrollTop = fy * viewport.scrollHeight - (event.clientY - rect.top)
  }

  let drag: { id: number; x: number; y: number; left: number; top: number } | undefined
  const onPointerDown = (event: PointerEvent) => {
    if (!canvas || event.button !== 0) return
    if (event.target instanceof Element && event.target.closest('[data-loc]')) return
    if (viewport.scrollWidth <= viewport.clientWidth && viewport.scrollHeight <= viewport.clientHeight) return
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop }
    viewport.setPointerCapture(event.pointerId)
    canvas.classList.add('dragging')
    event.preventDefault()
  }
  const onPointerMove = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return
    viewport.scrollLeft = drag.left - (event.clientX - drag.x)
    viewport.scrollTop = drag.top - (event.clientY - drag.y)
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!drag || drag.id !== event.pointerId) return
    drag = undefined
    canvas?.classList.remove('dragging')
    if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId)
  }
  const onClick = (event: MouseEvent) => {
    const link = (event.target instanceof Element ? event.target : null)?.closest('[data-loc]')
    if (!link) return
    event.preventDefault()
    void showLoc(link.getAttribute('data-loc') ?? '')
  }
  viewport.addEventListener('click', onClick)
  viewport.addEventListener('wheel', onWheel, { passive: false })
  viewport.addEventListener('pointerdown', onPointerDown)
  viewport.addEventListener('pointermove', onPointerMove)
  viewport.addEventListener('pointerup', onPointerUp)
  viewport.addEventListener('pointercancel', onPointerUp)

  const resizeObserver = new ResizeObserver(() => {
    if (fitMode && naturalWidth && naturalHeight) setFit()
  })
  resizeObserver.observe(viewport)
  const themeSub = orca.on('theme', () => set(text, true))

  return {
    set,
    dispose() {
      clearTimeout(timer)
      seq++
      themeSub.dispose()
      resizeObserver.disconnect()
      viewport.removeEventListener('click', onClick)
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('pointerdown', onPointerDown)
      viewport.removeEventListener('pointermove', onPointerMove)
      viewport.removeEventListener('pointerup', onPointerUp)
      viewport.removeEventListener('pointercancel', onPointerUp)
    }
  }
}
