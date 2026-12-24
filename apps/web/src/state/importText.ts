import { GameFileError, parseGameFile, serializeGameState } from '@wordsolv/solver-core'
import type { I18n } from '../i18n'
import { restoreSemanticSession } from './semanticSession'
import { addMissing, newId, parseEntry } from './sessionStore'
import { restoreSettings } from './settingsStore'
import type { Session } from './types'

class ImportError extends Error {
  constructor(readonly key: 'import.broken' | 'import.newer') {
    super(key)
  }
}

/** A saved game as a new entry of the list. `state`: the game as JSON. */
function sessionOf(state: string): Session {
  const session = parseEntry({ id: newId(), name: '', state, updatedAt: Date.now() })
  if (typeof session === 'string') throw new ImportError(session === 'newer' ? 'import.newer' : 'import.broken')
  const { language, wordLength, boardCount } = session.state
  return { ...session, name: `${language.toUpperCase()} ${wordLength}×${boardCount}` } // shown by older versions of the app
}

/**
 * Reads whatever this app has ever written: a game as text, a game as JSON (older versions), or the file of "Download my
 * data", which is put back at once. Throws an error for `importProblem`.
 */
export function importText(text: string): { session: Session } | { games: number } {
  if (!text.trim().startsWith('{')) return { session: sessionOf(serializeGameState(parseGameFile(text).state)) }
  let data: Record<string, unknown>
  try {
    data = JSON.parse(text)
  } catch {
    throw new ImportError('import.broken')
  }
  const stored = (key: string): string | null => (typeof data[key] === 'string' ? data[key] : null)
  const sessions = stored('wordsolv:sessions')
  const semantic = stored('wordsolv.semantic.v1')
  const settings = stored('wordsolv:settings')
  if (sessions === null && semantic === null && settings === null) return { session: sessionOf(text) }
  const games = sessions === null ? 0 : addMissing(sessions) // first: it throws if the list is damaged
  if (semantic !== null) restoreSemanticSession(semantic)
  if (settings !== null) restoreSettings(settings)
  return { games }
}

/** What went wrong in `importText`, in the user's language. */
export function importProblem(error: unknown, { t }: I18n): string {
  if (error instanceof ImportError) return t(error.key)
  if (!(error instanceof GameFileError)) return t('import.broken')
  const text = t(`import.${error.code}`, error.values)
  // Without the first lines it is some other text, and a line number would not help.
  return error.line === null || error.code === 'headers' || error.code === 'newer' ? text : t('import.line', { n: error.line, text })
}
