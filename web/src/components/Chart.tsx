import type { KeyboardEvent, PointerEvent } from 'react'
import { useRef, useState } from 'react'
import type { Point } from '../data'
import { geometry, pointIndexAt } from '../derive'

const PAD = 3

interface Props {
  points: Point[]
  /** Chart units. CSS sets the drawn size, so these only fix the shape of the curve. */
  width: number
  height: number
  stepped: boolean
  /** What the chart shows, read out before any point is picked. */
  label: string
  format: (value: number) => string
  formatDay: (day: string) => string
  /** The large chart labels its highest and lowest values and its first and last dates. */
  axes?: boolean
}

const pct = (part: number, whole: number) => `${(part / whole) * 100}%`

export function Chart({ points, width, height, stepped, label, format, formatDay, axes = false }: Props) {
  const g = geometry(points, width, height, PAD, stepped)
  const wrap = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<number | null>(null)
  const active = picked !== null && picked < points.length ? picked : null

  const pickAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = wrap.current!.getBoundingClientRect()
    const pad = (PAD / width) * box.width
    setPicked(pointIndexAt(points, (e.clientX - box.left - pad) / (box.width - 2 * pad), stepped))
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

  return (
    <div className={`chart-wrap${axes ? ' with-axes' : ''}`} ref={wrap} tabIndex={0} role="group" aria-label={label}
      onPointerDown={pickAt} onPointerMove={pickAt}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPicked(null) }}
      onKeyDown={step} onFocus={() => setPicked((p) => p ?? points.length - 1)} onBlur={() => setPicked(null)}>
      <div className="chart-plot">
        <svg className="chart" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" aria-hidden="true">
          {axes && g.hi !== g.lo && (
            <>
              <line className="grid" x1={0} x2={width} y1={g.hiY} y2={g.hiY} />
              <line className="grid" x1={0} x2={width} y1={g.loY} y2={g.loY} />
            </>
          )}
          <polygon points={g.area} />
          <polyline points={g.line} />
        </svg>
        {axes && (
          <>
            <span className="chart-axis-y hi" style={{ top: pct(g.hiY, height) }} aria-hidden="true">{format(g.hi)}</span>
            {g.hi !== g.lo && (
              <span className="chart-axis-y lo" style={{ top: pct(g.loY, height) }} aria-hidden="true">{format(g.lo)}</span>
            )}
          </>
        )}
        {point && (
          <>
            <span className="chart-cursor" style={{ left: pct(mx, width) }} aria-hidden="true" />
            <span className="chart-dot" style={{ left: pct(mx, width), top: pct(my, height) }} aria-hidden="true" />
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
