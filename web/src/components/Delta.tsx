import type { Good } from '../data'
import type { Change } from '../derive'
import { ARROWS, deltaTone, direction, formatChange } from '../derive'
import type { Strings } from '../i18n'

/** Status color never carries meaning alone, so a screen reader hears the judgment as a word. */
function Judgment({ tone, t }: { tone: ReturnType<typeof deltaTone>; t: Strings }) {
  if (tone === 'neutral') return null
  return <span className="sr-only">{tone === 'good' ? t.goodNews : t.badNews}</span>
}

/** A signed change against a named period, colored by whether the move is good news. */
export function DeltaPill({ change, good, period, t }: { change: Change; good: Good; period: string; t: Strings }) {
  const tone = deltaTone(change, good)
  return (
    <span className={`pill ${tone}`}>
      <span className="arrow" aria-hidden="true">{ARROWS[direction(change)]}</span> {formatChange(change)} · {period}
      <Judgment tone={tone} t={t} />
    </span>
  )
}

/** The same arrow beside plain text, for a value that is not in a pill. */
export function DeltaArrow({ change, good, t }: { change: Change; good: Good; t: Strings }) {
  const tone = deltaTone(change, good)
  return (
    <>
      <span className={`arrow ${tone}`} aria-hidden="true">{ARROWS[direction(change)]}</span>
      <Judgment tone={tone} t={t} />
    </>
  )
}
