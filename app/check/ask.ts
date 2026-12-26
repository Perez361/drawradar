export interface Reply {
  ok: boolean
  message: string
}

/** Runs something on the server. A lost connection becomes a message instead of a crash. */
export async function ask<T extends Reply>(action: () => Promise<T>): Promise<T | Reply> {
  try {
    return await action()
  } catch {
    return { ok: false, message: 'Could not reach the server. Reload the page and try again.' }
  }
}
