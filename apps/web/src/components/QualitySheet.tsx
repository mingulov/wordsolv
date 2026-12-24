import type { JSX } from 'react'
import type { GuessRating } from '@wordsolv/solver-core'
import { useI18n, type I18n } from '../i18n'
import { Sheet } from './Sheet'

function verdict(r: GuessRating, { t }: I18n): string {
  if (r.word === r.bestWord) return t('quality.best')
  if (r.bestScore !== null && r.score >= r.bestScore * 0.9) return t('quality.good')
  return t('quality.better', { word: r.bestWord })
}

export function QualitySheet({ ratings, onClose }: { /** null: still being calculated */ ratings: GuessRating[] | null; onClose: () => void }): JSX.Element {
  const i18n = useI18n()
  const { t } = i18n
  return (
    <Sheet title={t('quality.title')} onClose={onClose}>
      {ratings === null && <p className="waiting" role="status">{t('game.thinking')}</p>}
      {ratings?.length === 0 && <p>{t('quality.empty')}</p>}
      <ol className="quality" data-testid="quality">
        {ratings?.map((r, i) => (
          <li key={i} data-testid={`quality-${i}`}>
            <b>{r.word}</b> <span>{verdict(r, i18n)}</span>
            <small className="dim">{t('quality.left', { a: r.candidatesBefore.toLocaleString(i18n.lang), b: r.candidatesAfter.toLocaleString(i18n.lang) })}</small>
          </li>
        ))}
      </ol>
    </Sheet>
  )
}
