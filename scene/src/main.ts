// Entry of the standalone debug page (scene/index.html).
import { createMainState } from './main-state'
import { installScene } from './main-scene'
import { installRender } from './main-render'
import { bootstrap } from './main-ui'

async function main() {
  const s = createMainState()
  installScene(s)
  installRender(s)
  bootstrap(s)
}

main().catch((err) => {
  console.error(err)
  const fb = document.querySelector('#fallback') as HTMLElement
  fb.hidden = false
  fb.textContent = `Error: ${err?.message ?? err}`
})
