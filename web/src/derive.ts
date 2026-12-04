import type { ChangeKind, Point, Series } from './data'

export const RANGES = { '6M': 182, '1Y': 365, '3Y': 1095 } as const
export type Range = keyof typeof RANGES

const DAY = 86_400_000
const time = (d: string) => Date.parse(`${d}T00:00:00Z`)
const shift = (d: string, days: number) => new Date(time(d) - days * DAY).toISOString().slice(0, 10)

export function last(s: Series): Point {
  return s.points[s.points.length - 1]!
}

export interface Change {
  value: number
  kind: ChangeKind
}

function diff(s: Series, from: number, to: number): Change {
  return s.change === 'diff' ? { value: to - from, kind: 'diff' } : { value: (to / from - 1) * 100, kind: 'pct' }
}

/** The latest move is the last point against the one before. For a decision series it is the last decision against the one it replaced. */
export function latestChange(s: Series): Change {
  const p = s.points
  if (s.frequency === 'event') {
    for (let i = p.length - 1; i > 0; i--) {
      if (p[i]![1] !== p[i - 1]![1]) return diff(s, p[i - 1]![1], p[i]![1])
    }
    return { value: 0, kind: s.change }
  }
  return diff(s, p[p.length - 2]![1], p[p.length - 1]![1])
}

/** Points inside the range ending at the last point. A decision series also keeps the value in force at the window start. */
export function windowed(s: Series, range: Range): Point[] {
  const cutoff = shift(last(s)[0], RANGES[range])
  const inside = s.points.filter(([d]) => d >= cutoff)
  if (s.frequency === 'event') {
    const before = s.points.filter(([d]) => d < cutoff).at(-1)
    if (before && inside[0]?.[0] !== cutoff) inside.unshift([cutoff, before[1]])
  }
  return inside.length >= 2 ? inside : s.points.slice(-2)
}

// How far after the range start a series' first point can fall and still count as covering it.
const SLACK_DAYS = { daily: 7, monthly: 31, event: 0 } as const

/** False when the series starts after the range does, so "over 3Y" would claim more history than there is. */
export function coversRange(s: Series, pts: Point[], range: Range): boolean {
  return time(pts[0]![0]) - time(shift(last(s)[0], RANGES[range])) <= SLACK_DAYS[s.frequency] * DAY
}

/** The indicators a chip and a search box leave on the page. 'all' keeps every group. */
export function filterSeries(series: Series[], group: string, query: string): Series[] {
  const q = query.trim().toLowerCase()
  return series.filter((s) => (group === 'all' || s.group === group) &&
    (q === '' || `${s.name.th} ${s.name.en} ${s.sub.th} ${s.sub.en} ${s.id}`.toLowerCase().includes(q)))
}

export function rangeChange(s: Series, pts: Point[]): Change {
  return diff(s, pts[0]![1], pts[pts.length - 1]![1])
}

export interface Geometry {
  line: string
  area: string
  baseY: number
  /** One [x, y] per data point, in chart units, for marking the point a reader is looking at. */
  marks: [number, number][]
  lo: number
  hi: number
  /** Where the lowest and highest values sit, for the axis labels of the large chart. */
  loY: number
  hiY: number
}

/** SVG coordinates for points placed by date. `stepped` draws a decision series as flat runs between decisions. */
export function geometry(pts: Point[], w: number, h: number, pad: number, stepped: boolean): Geometry {
  const t0 = time(pts[0]![0])
  const span = time(pts[pts.length - 1]![0]) - t0 || 1
  const values = pts.map(([, v]) => v)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  const k = hi - lo || 1
  const x = (d: string) => pad + ((time(d) - t0) / span) * (w - 2 * pad)
  // A series that never moved has no scale, so its line runs through the middle instead of the floor.
  const y = (v: number) => pad + (h - 2 * pad) * (hi === lo ? 0.5 : 1 - (v - lo) / k)
  const xy: [number, number][] = []
  pts.forEach(([d, v], i) => {
    if (stepped && i > 0) xy.push([x(d), y(pts[i - 1]![1])])
    xy.push([x(d), y(v)])
  })
  const line = xy.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const area = `${line} ${xy.at(-1)![0].toFixed(1)},${h} ${xy[0]![0].toFixed(1)},${h}`
  const marks = pts.map(([d, v]): [number, number] => [x(d), y(v)])
  return { line, area, baseY: y(pts[0]![1]), marks, lo, hi, loY: y(lo), hiY: y(hi) }
}

/**
 * The point a pointer at `fraction` of the plot's width points at, where 0 is the first date and 1 the last.
 * A decision series answers with the decision in force on that date, since the rate holds until the next one.
 */
export function pointIndexAt(pts: Point[], fraction: number, stepped: boolean): number {
  const t0 = time(pts[0]![0])
  const t = t0 + Math.min(1, Math.max(0, fraction)) * (time(pts[pts.length - 1]![0]) - t0)
  if (stepped) {
    let i = 0
    while (i + 1 < pts.length && time(pts[i + 1]![0]) <= t) i++
    return i
  }
  let best = 0
  for (let i = 1; i < pts.length; i++) {
    if (Math.abs(time(pts[i]![0]) - t) < Math.abs(time(pts[best]![0]) - t)) best = i
  }
  return best
}

export function formatValue(s: Series, v: number): string {
  return v.toFixed(s.decimals) + s.unit
}

/** A value with every digit the data file keeps (two past the card's), dropping trailing zeros down to the card's. */
export function formatPrecise(s: Series, v: number): string {
  const full = v.toFixed(s.decimals + 2)
  const keep = full.length - 2
  return full.slice(0, keep) + full.slice(keep).replace(/0+$/, '') + s.unit
}

export function formatChange(c: Change, decimals = 2): string {
  const sign = c.value > 0 ? '+' : c.value < 0 ? '−' : ''
  return sign + Math.abs(c.value).toFixed(decimals) + (c.kind === 'pct' ? '%' : '')
}

export function direction(c: Change): 'up' | 'down' | 'flat' {
  const shown = Number(Math.abs(c.value).toFixed(2))
  return shown === 0 ? 'flat' : c.value > 0 ? 'up' : 'down'
}
