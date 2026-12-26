/** Reads the text in a picture. This happens in the browser, so the picture is not sent anywhere. */
export async function readPicture(picture: File): Promise<string> {
  const { createWorker, PSM } = await import('tesseract.js')
  // The files are put there by scripts/copy-text-reader.mjs.
  const worker = await createWorker('eng', 1, { workerPath: '/ocr/worker.min.js', corePath: '/ocr', langPath: '/ocr' })
  try {
    // As one block of text, a bet and its odds stay on the same line.
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK })
    const { data } = await worker.recognize(picture)
    return data.text
  } finally {
    await worker.terminate()
  }
}
