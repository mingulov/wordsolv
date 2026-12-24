import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { MAX_BOARDS, WORD_LENGTHS, type Language } from '@wordsolv/solver-core'
import { useSettings } from '../App'
import { useI18n } from '../i18n'
import { gameDetails, gameName, kindKey } from '../state/gameName'
import { MAX_GUESSES, solveRowOf } from '../state/gameReducer'
import { downloadOwnData } from '../state/ownData'
import { canPastePicture, pastePictures, usePastedPictures } from '../state/pictures'
import { deleteDamaged, deleteSession, loadStore, saveSession, startGame, usualGuesses } from '../state/sessionStore'
import { loadSettings } from '../state/settingsStore'
import type { GameKind, Session } from '../state/types'
import { AboutDialog } from './AboutDialog'
import { FileButton } from './FileButton'
import { Icon } from './Icon'
import { ImportSheet } from './ImportSheet'
import { Notice, type NoticeContent } from './Notice'
import { ReadSheet } from './ReadSheet'
import { SettingsDialog } from './SettingsDialog'

interface Props {
  /** Pictures that another app shared with this one. */
  shared?: Blob[] | null
  /** The app was opened with a link whose game cannot be read. */
  badLink?: boolean
  onOpen: (s: Session) => void
  onResume: (id: string) => void
  onOpenSemantic: () => void
}

function solvedBoards({ state }: Session): number {
  return state.boards.filter((_, b) => solveRowOf(state, b) !== -1).length
}

function timeOf(ms: number, lang: string): string {
  const then = new Date(ms)
  const today = then.toDateString() === new Date().toDateString()
  return then.toLocaleString(lang, today ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** One choice of a few, as buttons. */
function Choice<T extends string | number>({ label, value, options, onChange, testId }: {
  label: string
  value: T
  options: readonly (readonly [T, string])[]
  onChange: (v: T) => void
  testId: string
}): JSX.Element {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map(([v, text]) => (
          <label key={v} className={v === value ? 'on' : ''}>
            <input type="radio" name={testId} data-testid={`${testId}-${v}`} checked={v === value} onChange={() => onChange(v)} />
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function SetupScreen({ shared = null, badLink = false, onOpen, onResume, onOpenSemantic }: Props): JSX.Element {
  const i18n = useI18n()
  const { t, n, lang } = i18n
  const { settings, update } = useSettings()
  const { last } = settings
  const [language, setLanguage] = useState<Language>(last?.language ?? lang)
  const [wordLength, setWordLength] = useState(last?.wordLength ?? 5)
  const [boardCount, setBoardCount] = useState(last?.boardCount ?? 4)
  const [maxGuesses, setMaxGuesses] = useState(last?.maxGuesses ? String(last.maxGuesses) : '')
  const [hard, setHard] = useState(last?.hard ?? false)
  const [oneByOne, setOneByOne] = useState(last?.oneByOne ?? false)
  const [practice, setPractice] = useState(last?.practice ?? false)
  const [badLimit, setBadLimit] = useState(false)
  const [store, setStore] = useState(loadStore)
  const [notice, setNotice] = useState<NoticeContent | null>(null)
  const [dialog, setDialog] = useState<'settings' | 'about' | 'import' | null>(null)
  const [pictures, setPictures] = useState<Blob[] | null>(null)
  const refresh = (): void => setStore(loadStore())
  usePastedPictures(setPictures)
  useEffect(() => {
    if (shared) setPictures(shared)
  }, [shared])
  useEffect(() => {
    if (badLink) setNotice({ text: t('import.link') })
  }, [badLink])
  const paste = async (): Promise<void> => {
    const pasted = await pastePictures()
    if (pasted.length > 0) setPictures(pasted)
    else setNotice({ text: t('read.noPicture') })
  }

  useEffect(() => {
    window.addEventListener('storage', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('storage', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  const start = (kind: GameKind): void => {
    startGame(
      kind,
      (session) => {
        update({ last: kind })
        onOpen(session)
      },
      () => setNotice({ text: t('error.network') }),
    )
  }
  const startOther = (): void => {
    const limit = maxGuesses.trim() === '' ? undefined : Number(maxGuesses)
    if (limit !== undefined && !(Number.isInteger(limit) && limit >= 1 && limit <= MAX_GUESSES)) {
      setBadLimit(true)
      return
    }
    start({
      language, wordLength, boardCount,
      ...(limit !== undefined && { maxGuesses: limit }),
      ...(hard && boardCount === 1 && { hard }),
      ...(oneByOne && boardCount > 1 && { oneByOne }),
      ...(practice && { practice }),
    })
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

  const usual: GameKind[] = [4, 1].map((n) => ({ language: lang, wordLength: 5, boardCount: n }))
  const kinds = [...(last ? [last] : []), ...usual].filter((k, i, all) => all.findIndex((x) => kindKey(x) === kindKey(k)) === i)
  const [newest] = store.sessions
  const unfinished = newest && solvedBoards(newest) < newest.state.boardCount ? newest : null

  const details = (s: Session): string => {
    const solved = solvedBoards(s)
    const all = s.state.boardCount
    return [timeOf(s.updatedAt, lang), solved === all ? t('setup.won') : all > 1 ? t('setup.solved', { a: solved, b: all }) : null].filter(Boolean).join(' · ')
  }

  return (
    <div className="app page">
      <header className="bar">
        <h1 className="logo">{t('app.title')}</h1>
        <button className="ico" data-testid="settings-open" aria-label={t('dialog.settings')} onClick={() => setDialog('settings')}><Icon name="settings" /></button>
      </header>
      <p className="intro">{t('app.about')}</p>

      {unfinished && (
        <button className="card continue" data-testid="continue" onClick={() => onResume(unfinished.id)}>
          <b>{t('setup.continue')}: {gameName(unfinished.state, i18n)}</b>
          <span>{unfinished.state.guesses.slice(-4).join(', ') || t('setup.empty')}</span>
        </button>
      )}

      <h2>{t('setup.newGame')}</h2>
      <div className="cards">
        {kinds.map((k) => (
          <button className="card" key={kindKey(k)} data-testid={`start-${kindKey(k)}`} onClick={() => start(k)}>
            <span className={`pic p${k.boardCount <= 4 ? k.boardCount : 'many'}`} aria-hidden="true">{Array.from({ length: Math.min(k.boardCount, 9) }, (_, i) => <i key={i} />)}</span>
            <b>{gameName(k, i18n)}</b>
            <span>{gameDetails(k, i18n)}</span>
          </button>
        ))}
        <button className="card" data-testid="setup-open-semantic" onClick={onOpenSemantic}>
          <span className="pic bars" aria-hidden="true"><i /><i /><i /></span>
          <b>{t('setup.contexto')}</b>
          <span>{t('setup.contextoHint')}</span>
        </button>
        <FileButton className="card" testId="picture" onFiles={setPictures}>
          <Icon name="camera" />
          <b>{t('read.start')}</b>
          <span>{t('read.startHint')}</span>
        </FileButton>
      </div>

      <div className="links">
        {canPastePicture() && <button className="link" data-testid="picture-paste" onClick={() => void paste()}>{t('read.paste')}</button>}
        <button className="link" data-testid="import-open" onClick={() => setDialog('import')}>{t('import.title')}</button>
      </div>

      <details className="other" data-testid="setup-other">
        <summary>{t('setup.other')}</summary>
        <Choice label={t('setup.language')} testId="language" value={language} onChange={setLanguage} options={[['ru', 'Русский'], ['en', 'English']]} />
        <Choice label={t('setup.length')} testId="length" value={wordLength} onChange={setWordLength} options={WORD_LENGTHS.map((x) => [x, String(x)] as const)} />
        <div className="fields">
          <label>
            {t('setup.boards')}
            <select data-testid="boards" value={boardCount} onChange={(e) => setBoardCount(Number(e.target.value))}>
              {Array.from({ length: MAX_BOARDS }, (_, i) => i + 1).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
          </label>
          <label>
            {t('setup.maxGuesses')}
            <input
              type="text" inputMode="numeric" data-testid="limit" aria-invalid={badLimit}
              placeholder={String(usualGuesses({ boardCount, oneByOne }))}
              value={maxGuesses}
              onChange={(e) => {
                setBadLimit(false)
                setMaxGuesses(e.target.value)
              }}
            />
          </label>
        </div>
        <div className="checks">
          {boardCount === 1
            ? <label><input type="checkbox" data-testid="hard" checked={hard} onChange={(e) => setHard(e.target.checked)} />{t('setup.hard')}</label>
            : <label><input type="checkbox" data-testid="one-by-one" checked={oneByOne} onChange={(e) => setOneByOne(e.target.checked)} />{t('setup.oneByOne')}</label>}
          <label><input type="checkbox" data-testid="practice" checked={practice} onChange={(e) => setPractice(e.target.checked)} />{t('setup.practice')}</label>
        </div>
        <button className="btn primary" data-testid="setup-new-game" onClick={startOther}>{t('setup.start')}</button>
        {badLimit && <p className="banner error" role="alert">{t('setup.badLimit', { n: MAX_GUESSES })}</p>}
      </details>

      {store.newer > 0 && <p className="banner warn" data-testid="store-newer">{t('data.newer')}</p>}
      {store.damaged > 0 && (
        <div className="banner warn" data-testid="store-damaged">
          <p>{t('data.damaged', { n: store.damaged })}</p>
          <button className="btn" onClick={downloadOwnData}>{t('data.download')}</button>{' '}
          <button
            className="btn"
            onClick={() => {
              deleteDamaged()
              refresh()
            }}
          >
            {t('setup.delete')}
          </button>
        </div>
      )}
      {store.sessions.length > 0 && <h2>{t('setup.sessions')}</h2>}
      <ul className="saved" data-testid="setup-sessions">
        {store.sessions.map((s) => (
          <li key={s.id}>
            <button className="open" data-testid={`session-${s.id}`} onClick={() => onResume(s.id)}>
              <b>{gameName(s.state, i18n)}</b> <small>{details(s)}</small>
              <span>{s.state.guesses.join(', ') || t('setup.empty')}</span>
            </button>
            <button className="ico" data-testid={`delete-${s.id}`} aria-label={t('setup.deleteGame', { name: gameName(s.state, i18n) })} onClick={() => remove(s)}>
              <Icon name="trash" />
            </button>
          </li>
        ))}
      </ul>
      <footer><button className="link" data-testid="about-open" onClick={() => setDialog('about')}>{t('dialog.about')}</button></footer>

      <Notice notice={notice} onClose={() => setNotice(null)} />
      {pictures && (
        <ReadSheet
          pictures={pictures}
          games={store.sessions.filter((s) => s.state.guesses.length > 0)}
          onUpdate={onOpen}
          onNew={onOpen}
          onClose={() => setPictures(null)}
        />
      )}
      {dialog === 'settings' && <SettingsDialog onClose={() => setDialog(null)} />}
      {dialog === 'import' && (
        <ImportSheet
          onGame={onOpen}
          onRestored={(games) => {
            setDialog(null)
            refresh()
            update(loadSettings())
            setNotice({ text: n('import.restored', games) })
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} />}
    </div>
  )
}
