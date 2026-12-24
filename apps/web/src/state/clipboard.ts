/** Copy text; false if this browser does not allow it. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Not a secure page, or an old browser: the older way needs a selected field.
    const field = document.createElement('textarea')
    field.value = text
    ;(document.querySelector('dialog[open]') ?? document.body).append(field)
    field.select()
    const copied = document.execCommand?.('copy') ?? false
    field.remove()
    return copied
  }
}
