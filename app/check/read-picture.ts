import type { Worker } from 'tesseract.js'

/** The reader itself could not be downloaded, so nothing is wrong with the picture. */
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

/** Reads the text in a picture. This happens in the browser, so the picture is not sent anywhere. */
export async function readPicture(picture: File): Promise<string> {
  const reader = await startReader().catch((cause) => {
    throw new NoReaderError('The text reader did not start.', { cause })
  })
  try {
    const { data } = await reader.recognize(picture)
    return data.text
  } finally {
    await reader.terminate()
  }
}
