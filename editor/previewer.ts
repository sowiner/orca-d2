import { start } from './sync'
import { createPreview } from './preview'

// D2 previewer: read-only render of the open .d2 file.
const pane = document.createElement('div')
pane.style.cssText = 'height:100vh'

document.body.style.margin = '0'
document.body.append(pane)

const preview = createPreview(pane)
const doc = await start()
preview.set(doc.value, true)

doc.onReplace((value) => preview.set(value, true))
window.addEventListener('beforeunload', () => preview.dispose())
