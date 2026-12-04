import type { KeyboardEvent, PointerEvent } from 'react'
import { useRef, useState } from 'react'
import type { Point } from '../data'
import type { ChartMode } from '../derive'
import { dataDomain, formatTick, geometry, niceTicks, pointIndexAt } from '../derive'

const PAD = 3

interface Props {
  points: Point[]
  /** Chart units. CSS sets the drawn size, so these only fix the shape of the curve. */
  width: number
  height: number
  mode: ChartMode
  /** What the chart shows, read out before any point is picked. */
  label: string
  format: (value: number) => string
  formatDay: (day: string) => string
  /** The large chart has round y ticks with gridlines and its first and last dates; the small one an end dot. */
  axes?: boolean
  /** Unit after each y tick. */
  unit?: string
}

const pct = (part: number, whole: number) => `${(part / whole) * 100}%`

export function Chart({ points, width, height, mode, label, format, formatDay, axes = false, unit = '' }: Props) {
  const data = dataDomain(points, mode)
  const ticks = axes ? niceTicks(data.lo, data.hi) : null
  const domain = ticks ? { lo: ticks.values[0]!, hi: ticks.values.at(-1)! } : data
  const g = geometry(points, width, height, PAD, mode, domain)
  const plot = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const active = picked !== null && picked < points.length ? picked : null

  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = plot.current!.getBoundingClientRect()
    const pad = (PAD / width) * box.width
    setPicked(pointIndexAt(points, (e.clientX - box.left - pad) / (box.width - 2 * pad), mode))
  }

  const step = (e: KeyboardEvent<HTMLDivElement>) => {
    const end = points.length - 1
    const move = { ArrowLeft: (i: number) => i - 1, ArrowRight: (i: number) => i + 1, Home: () => 0, End: () => end }[e.key]
    if (!move) return
    e.preventDefault()
    setPicked((p) => Math.min(end, Math.max(0, move(p !== null && p <= end ? p : end))))
  }

  const point = active === null ? null : points[active]!
  const [mx, my] = active === null ? [0, 0] : g.marks[active]!
  const side = mx / width < 0.15 ? ' start' : mx / width > 0.85 ? ' end' : ''
  const [ex, ey] = g.marks.at(-1)!
  const tickLabels = ticks ? ticks.values.map((v) => formatTick(v, ticks.decimals, unit)) : []

  return (
    <div className={`chart-wrap${axes ? ' with-axes' : ''}`} tabIndex={0} role="group" aria-label={label}
      onPointerDown={pickAt} onPointerMove={pickAt}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPicked(null) }}
      onKeyDown={step} onFocus={() => setPicked((p) => p ?? points.length - 1)} onBlur={() => setPicked(null)}>
      {ticks && (
        <div className="chart-axis-y" style={{ width: `${Math.max(...tickLabels.map((l) => l.length))}ch` }} aria-hidden="true">
          {ticks.values.map((v, i) => <span key={v} style={{ top: pct(g.y(v), height) }}>{tickLabels[i]}</span>)}
        </div>
      )}
      <div className="chart-plot" ref={plot}>
        <svg className="chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {ticks?.values.map((v) => <line key={v} className="grid" x1={0} x2={width} y1={g.y(v)} y2={g.y(v)} />)}
          {g.zeroY !== null && <line className="zero" x1={0} x2={width} y1={g.zeroY} y2={g.zeroY} />}
          {mode !== 'bars' && <polyline points={g.line} />}
        </svg>
        {g.bars.map((b, i) => (
          <span key={points[i]![0]} className={`chart-bar${b.negative ? ' neg' : ''}${i === active ? ' on' : ''}`}
            style={{ left: pct(b.x, width), width: `min(24px, calc(${pct(b.slot, width)} - 2px))`,
              top: pct(b.top, height), height: pct(b.bottom - b.top, height) }} aria-hidden="true" />
        ))}
        {!axes && mode !== 'bars' && (
          <span className="chart-end" style={{ left: pct(ex, width), top: pct(ey, height) }} aria-hidden="true" />
        )}
        {point && (
          <>
            <span className="chart-cursor" style={{ left: pct(mx, width) }} aria-hidden="true" />
            {mode !== 'bars' && <span className="chart-dot" style={{ left: pct(mx, width), top: pct(my, height) }} aria-hidden="true" />}
            <span className={`chart-tip${side}`} style={{ left: pct(mx, width) }} aria-hidden="true">
              <b>{format(point[1])}</b>
              <small>{formatDay(point[0])}</small>
            </span>
          </>
        )}
      </div>
      <span className="sr-only" aria-live="polite">{point ? `${formatDay(point[0])} ${format(point[1])}` : ''}</span>
      {axes && (
        <div className="chart-axis-x" aria-hidden="true">
          <span>{formatDay(points[0]![0])}</span>
          <span>{formatDay(points[points.length - 1]![0])}</span>
        </div>
      )}
    </div>
  )
}
