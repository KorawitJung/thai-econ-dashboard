import type { Good } from '../data'
import type { Change } from '../derive'
import { ARROWS, deltaTone, direction, formatChange } from '../derive'

/** A signed change against a named period, colored by whether the move is good news. */
export function DeltaPill({ change, good, period }: { change: Change; good: Good; period: string }) {
  return (
    <span className={`pill ${deltaTone(change, good)}`}>
      <span className="arrow" aria-hidden="true">{ARROWS[direction(change)]}</span> {formatChange(change)} · {period}
    </span>
  )
}

/** The same arrow beside plain text, for a value that is not in a pill. */
export function DeltaArrow({ change, good }: { change: Change; good: Good }) {
  return <span className={`arrow ${deltaTone(change, good)}`} aria-hidden="true">{ARROWS[direction(change)]}</span>
}
