import type { Worker } from 'tesseract.js'

/** The reader itself could not be downloaded, so nothing is wrong with the pictures. */
export class NoReaderError extends Error {}

async function startReader() {
  const { createWorker, PSM } = await import('tesseract.js')
  const reader = await new Promise<Worker>((resolve, reject) => {
    // The files are put there by scripts/copy-text-reader.mjs.
    const files = { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr' }
    // Tesseract reports some failed downloads only to its error handler, and then never answers.
    createWorker('eng', 1, { ...files, errorHandler: reject }).then(resolve, reject)
  })
  // As one block of text, a bet and its odds stay on the same line.
  await reader.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
  return reader
}

/** Reads the text in each picture. This happens in the browser, so the pictures are not sent anywhere. */
export async function readPictures(pictures: Blob[]): Promise<string[]> {
  const reader = await startReader().catch((cause) => {
    throw new NoReaderError('The text reader did not start.', { cause })
  })
  try {
    const texts: string[] = []
    for (const picture of pictures) texts.push((await reader.recognize(picture)).data.text)
    return texts
  } finally {
    await reader.terminate()
  }
}

/** The pictures that came in through the phone's share menu. Each one is handed out only once. */
export async function takeSharedPictures(): Promise<Blob[]> {
  // public/sw.js puts them there.
  const name = 'shared-pictures'
  if (!('caches' in window) || !(await caches.has(name))) return []
  const box = await caches.open(name)
  const pictures = await Promise.all((await box.keys()).map(async (key) => (await box.match(key))!.blob()))
  await caches.delete(name)
  return pictures
}
