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
  .d2-toolbar button { font: inherit; color: inherit; background: transparent; border: 1px solid var(--orca-border, rgba(128,128,128,0.4)); border-radius: 4px; padding: 1px 8px; cursor: pointer; }
  .d2-toolbar button:hover { background: rgba(128,128,128,0.18); }
  .d2-zoom { min-width: 48px; text-align: center; }
  .d2-pane { box-sizing: border-box; flex: 1; min-height: 0; overflow: auto; padding: 12px; }
  .d2-center { box-sizing: border-box; min-width: 100%; min-height: 100%; display: flex; }
  .d2-canvas { flex: none; margin: auto; cursor: grab; user-select: none; -webkit-user-select: none; }
  .d2-canvas.dragging { cursor: grabbing; }
  .d2-canvas > svg { display: block; width: 100%; height: 100%; }
  .d2-pane .d2-error { margin: 0; color: var(--orca-error, #d33); font: 12px ui-monospace, monospace; white-space: pre-wrap; }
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
  target.replaceChildren(toolbar, viewport)

  let text = ''
  let seq = 0
  let timer: number | undefined
  let wrap: HTMLDivElement | undefined
  let canvas: HTMLDivElement | undefined
  let naturalWidth = 0
  let naturalHeight = 0
  let zoom = 1
  let fitMode = true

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
      viewport.removeEventListener('wheel', onWheel)
      viewport.removeEventListener('pointerdown', onPointerDown)
      viewport.removeEventListener('pointermove', onPointerMove)
      viewport.removeEventListener('pointerup', onPointerUp)
      viewport.removeEventListener('pointercancel', onPointerUp)
    }
  }
}
