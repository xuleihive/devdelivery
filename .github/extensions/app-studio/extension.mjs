import { createCanvas, joinSession } from '@microsoft/copilot-sdk/extension'
import { readFileSync } from 'node:fs'
import { openPreview, closePreview } from './panel.mjs'

const manifest = JSON.parse(readFileSync(new URL('./extension.json', import.meta.url), 'utf8'))
await joinSession({
  canvases: {
    definitions: [
      createCanvas({ ...manifest.canvases[0], open: openPreview, onClose: closePreview })
    ]
  }
})
