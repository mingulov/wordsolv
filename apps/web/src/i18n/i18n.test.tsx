import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { en, type MsgKey } from './en'
import { I18nProvider, translator, useI18n } from './index'
import { ru } from './ru'

function Probe(): React.JSX.Element {
  const { t } = useI18n()
  return <span data-testid="t">{t('setup.start')}</span>
}

it('uses the chosen language', () => {
  render(<I18nProvider lang="ru"><Probe /></I18nProvider>)
  expect(screen.getByTestId('t').textContent).toBe('Начать')
})

it('fills in values and picks the plural form', () => {
  const { t, n } = translator('ru')
  expect(t('entry.again', { word: 'терка' })).toContain('«терка»')
  expect([1, 2, 5, 11, 21, 22, 104].map((x) => n('n.words', x))).toEqual([
    '1 слово', '2 слова', '5 слов', '11 слов', '21 слово', '22 слова', '104 слова',
  ])
  expect([1, 2].map((x) => translator('en').n('n.words', x))).toEqual(['1 word', '2 words'])
})

it('both languages have the same keys and the same placeholders', () => {
  expect(Object.keys(ru).sort()).toEqual(Object.keys(en).sort())
  const names = (s: string): string[] => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
  for (const key of Object.keys(en) as MsgKey[]) expect([key, names(ru[key])]).toEqual([key, names(en[key])])
})
