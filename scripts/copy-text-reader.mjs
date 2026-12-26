// Puts the files of the text reader in public/ocr. That way pictures are read in the visitor's own
// browser, without sending them anywhere or loading code from another website.

import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { basename } from 'node:path'

const CORE = 'node_modules/tesseract.js-core'

mkdirSync('public/ocr', { recursive: true })
for (const file of [
  'node_modules/tesseract.js/dist/worker.min.js',
  'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
  // One for each kind of phone or computer. The browser only downloads the one it needs.
  ...readdirSync(CORE).filter((name) => name.endsWith('-lstm.wasm.js')).map((name) => `${CORE}/${name}`),
]) {
  copyFileSync(file, `public/ocr/${basename(file)}`)
}
