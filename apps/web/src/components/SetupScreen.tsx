import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { defaultMaxGuesses, type Language } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { MAX_GUESSES } from '../state/gameReducer'
import { downloadOwnData } from '../state/ownData'
import { deleteDamaged, deleteSession, loadStore, newSession, saveSession } from '../state/sessionStore'
import type { Session } from '../state/types'
import { Notice, type NoticeContent } from './Notice'

export function SetupScreen({
  onOpen,
  onResume,
  onOpenSemantic,
}: {
  onOpen: (s: Session) => void
  onResume: (id: string) => void
  onOpenSemantic: () => void
}): JSX.Element {
  const { t } = useI18n()
  const { settings } = useSettings()
  const [language, setLanguage] = useState<Language>('ru')
  const [wordLength, setWordLength] = useState(5)
  const [boardCount, setBoardCount] = useState(4)
  const [maxGuesses, setMaxGuesses] = useState<number | ''>('')
  const [badLimit, setBadLimit] = useState(false)
  const [store, setStore] = useState(loadStore)
  const [notice, setNotice] = useState<NoticeContent | null>(null)
  const refresh = (): void => setStore(loadStore())

  useEffect(() => {
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const start = (): void => {
    if (maxGuesses !== '' && !(Number.isInteger(maxGuesses) && maxGuesses >= 1 && maxGuesses <= MAX_GUESSES)) {
      setBadLimit(true)
      return
    }
    onOpen(newSession(language, wordLength, boardCount, maxGuesses === '' ? undefined : maxGuesses, settings.modeOverride))
  }
  const remove = (s: Session): void => {
    deleteSession(s.id)
    refresh()
    const restore = (): void => {
      saveSession(s)
      refresh()
    }
    setNotice({ text: t('setup.deleted'), action: { label: t('notice.undo'), run: restore } })
  }

  return (
    <div className="screen">
      <h1>{t('app.title')}</h1>
      <section>
        <h2>{t('setup.otherGames')}</h2>
        <div className="row">
          <button data-testid="setup-open-semantic" onClick={onOpenSemantic}>
            {t('setup.semantic')}
          </button>
        </div>
      </section>
      <section>
        <h2>{t('setup.newGame')}</h2>
        <div className="row">
          <label>
            {t('setup.language')}{' '}
            <select value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
              <option value="ru">RU</option>
              <option value="en">EN</option>
            </select>
          </label>
          <label>
            {t('setup.length')}{' '}
            <select value={wordLength} onChange={(e) => setWordLength(Number(e.target.value))}>
              {[4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            {t('setup.boards')}{' '}
            <select value={boardCount} onChange={(e) => setBoardCount(Number(e.target.value))}>
              {Array.from({ length: 16 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </label>
          <label>
            {t('setup.maxGuesses')}{' '}
            <input
              type="number"
              min={1}
              max={MAX_GUESSES}
              placeholder={String(defaultMaxGuesses(boardCount))}
              value={maxGuesses}
              onChange={(e) => {
                setBadLimit(false)
                setMaxGuesses(e.target.value === '' ? '' : Number(e.target.value))
              }}
              style={{ width: '5em' }}
            />
          </label>
          <button data-testid="setup-new-game" onClick={start}>
            {t('setup.start')}
          </button>
        </div>
        {badLimit && <p className="banner error" role="alert">{t('setup.badLimit').replace('{n}', String(MAX_GUESSES))}</p>}
      </section>
      <section>
        <h2>{t('setup.sessions')}</h2>
        {store.newer > 0 && <p className="banner warn" data-testid="store-newer">{t('data.newer')}</p>}
        {store.damaged > 0 && (
          <div className="banner warn row" data-testid="store-damaged">
            <span>{t('data.damaged').replace('{n}', String(store.damaged))}</span>
            <button onClick={downloadOwnData}>{t('data.download')}</button>
            <button
              onClick={() => {
                deleteDamaged()
                refresh()
              }}
            >
              {t('setup.delete')}
            </button>
          </div>
        )}
        <div data-testid="setup-sessions">
          {store.sessions.length === 0 && <p>{t('setup.noSessions')}</p>}
          {store.sessions.map((s) => (
            <div key={s.id} className="row">
              <button data-testid={`session-${s.id}`} onClick={() => onResume(s.id)}>
                {s.name} · {s.state.guesses.length} {t('game.guesses')}
              </button>
              <button data-testid={`delete-${s.id}`} onClick={() => remove(s)}>{t('setup.delete')}</button>
            </div>
          ))}
        </div>
      </section>
      <Notice notice={notice} onClose={() => setNotice(null)} />
    </div>
  )
}
