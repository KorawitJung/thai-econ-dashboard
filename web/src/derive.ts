import type { ChangeKind, Good, Point, Series } from './data'

export const RANGES = { '1D': 1, '1W': 7, '1M': 30, '6M': 182, '1Y': 365, '3Y': 1095 } as const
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
  // A range shorter than the data's spacing falls back to the last two points, which can start well
  // before the cutoff (a monthly series at 1W), so distance either side counts, scaled to the range.
  const slack = Math.min(SLACK_DAYS[s.frequency], RANGES[range] / 2) * DAY
  return Math.abs(time(pts[0]![0]) - time(shift(last(s)[0], RANGES[range]))) <= slack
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

/** How a series draws: a line, flat runs between decisions, or columns from zero. */
export type ChartMode = 'line' | 'step' | 'bars'

export function chartMode(s: Series): ChartMode {
  return s.chart === 'bars' ? 'bars' : s.frequency === 'event' ? 'step' : 'line'
}

export interface Ticks {
  values: number[]
  /** Decimals of the step, so every label has the same number of digits. */
  decimals: number
}

const MANTISSAS = [1, 2, 2.5, 5]
const EPS = 1e-9

function decimalsOf(step: number): number {
  let d = 0
  while (d < 10 && Math.abs(Math.round(step * 10 ** d) - step * 10 ** d) > EPS) d++
  return d
}

/**
 * Round axis values that cover lo..hi: a step of 1, 2, 2.5 or 5 x 10^n giving 3 to maxTicks ticks.
 * Of those, the one that wastes the least height wins, then the finer one, so 2.00 to 2.50 reads in quarters.
 */
export function niceTicks(lo: number, hi: number, maxTicks = 5, minTicks = 3): Ticks {
  if (hi < lo) [lo, hi] = [hi, lo]
  if (hi - lo < EPS) {
    // A flat series has no range of its own, so give it a band around its value.
    const half = lo === 0 ? 1 : 10 ** Math.floor(Math.log10(Math.abs(lo))) / 2
    lo -= half
    hi += half
  }
  const base = 10 ** Math.floor(Math.log10((hi - lo) / maxTicks))
  const fits: { step: number; first: number; last: number; span: number; n: number }[] = []
  for (const magnitude of [base, base * 10, base * 100]) {
    for (const m of MANTISSAS) {
      const step = m * magnitude
      const first = Math.floor(lo / step + EPS)
      const last = Math.ceil(hi / step - EPS)
      const n = last - first + 1
      if (n <= maxTicks && n >= minTicks) fits.push({ step, first, last, span: (last - first) * step, n })
    }
  }
  if (fits.length === 0) throw new Error(`no round ticks for ${lo}..${hi}`)
  // Label as many values as fit, as long as the axis spans at most 10% more than the tightest fit;
  // past that, extra labels cost the line its height. Among equals, the finer step wins.
  const tightest = Math.min(...fits.map((f) => f.span))
  const best = fits.filter((f) => f.span <= tightest * 1.1 + EPS).sort((a, b) => b.n - a.n || a.step - b.step)[0]!
  const decimals = decimalsOf(best.step)
  const values = []
  for (let i = best.first; i <= best.last; i++) values.push(Number((i * best.step).toFixed(decimals)) || 0)
  return { values, decimals }
}

export function formatTick(v: number, decimals: number, unit: string): string {
  return v.toFixed(decimals) + unit
}

export interface Domain {
  lo: number
  hi: number
}

/** The values a small chart spans: its data, and zero too for columns, which grow from zero. */
export function dataDomain(pts: Point[], mode: ChartMode): Domain {
  const values = pts.map(([, v]) => v)
  const lo = Math.min(...values)
  const hi = Math.max(...values)
  return mode === 'bars' ? { lo: Math.min(lo, 0), hi: Math.max(hi, 0) } : { lo, hi }
}

/** One column, in chart units. `top` is above `bottom` whichever side of zero the value is on. */
export interface Bar {
  /** Centre and width of the column's slot. */
  x: number
  slot: number
  top: number
  bottom: number
  negative: boolean
}

export interface Geometry {
  /** Polyline points; empty for columns. */
  line: string
  bars: Bar[]
  /** One [x, y] per data point, in chart units, for marking the point a reader is looking at. */
  marks: [number, number][]
  /** Where zero sits when the domain runs from below it to above it, else null. */
  zeroY: number | null
  y: (v: number) => number
  /** Where a date sits across the plot: by time on a line, at its column's centre on a column chart. */
  x: (day: string) => number
}

/**
 * SVG coordinates. Lines place points by date; a step series draws flat runs between decisions;
 * columns sit in equal slots, one per point, and grow from zero.
 */
export function geometry(pts: Point[], w: number, h: number, pad: number, mode: ChartMode,
  domain: Domain = dataDomain(pts, mode)): Geometry {
  const { lo, hi } = domain
  const k = hi - lo || 1
  // A series that never moved has no scale, so its line runs through the middle instead of the floor.
  const y = (v: number) => pad + (h - 2 * pad) * (hi === lo ? 0.5 : 1 - (v - lo) / k)
  const zeroY = mode === 'bars' || (lo < 0 && hi > 0) ? y(0) : null
  if (mode === 'bars') {
    const slot = (w - 2 * pad) / pts.length
    const base = y(0)
    const bars = pts.map(([, v], i): Bar => {
      const top = y(v)
      return { x: pad + (i + 0.5) * slot, slot, top: Math.min(top, base), bottom: Math.max(top, base), negative: v < 0 }
    })
    const t0 = time(pts[0]![0])
    const tSpan = time(pts[pts.length - 1]![0]) - t0 || 1
    const x = (d: string) => {
      const i = pts.findIndex(([day]) => day === d)
      if (i >= 0) return bars[i]!.x
      return bars[0]!.x + ((time(d) - t0) / tSpan) * (bars[bars.length - 1]!.x - bars[0]!.x)
    }
    return { line: '', bars, marks: bars.map((b, i) => [b.x, y(pts[i]![1])]), zeroY, y, x }
  }
  const t0 = time(pts[0]![0])
  const span = time(pts[pts.length - 1]![0]) - t0 || 1
  const x = (d: string) => pad + ((time(d) - t0) / span) * (w - 2 * pad)
  const xy: [number, number][] = []
  pts.forEach(([d, v], i) => {
    if (mode === 'step' && i > 0) xy.push([x(d), y(pts[i - 1]![1])])
    xy.push([x(d), y(v)])
  })
  const line = xy.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ')
  const marks = pts.map(([d, v]): [number, number] => [x(d), y(v)])
  return { line, bars: [], marks, zeroY, y, x }
}

export type TickUnit = 'day' | 'month' | 'year'
export interface TimeTicks {
  days: string[]
  /** How a tick is named: a day and month, a month and year, or a year. */
  unit: TickUnit
}

const iso = (t: number) => new Date(t).toISOString().slice(0, 10)

function everyDays(first: string, last: string, k: number, start = time(first)): string[] {
  const out = []
  for (let t = start; t <= time(last); t += k * DAY) out.push(iso(t))
  return out
}

function mondays(first: string, last: string, k: number): string[] {
  const t = time(first)
  return everyDays(first, last, 7 * k, t + ((8 - new Date(t).getUTCDay()) % 7) * DAY)
}

function monthStarts(first: string, last: string, k: number): string[] {
  const out = []
  let [y, m] = first.split('-').map(Number) as [number, number]
  for (;;) {
    const d = `${y}-${String(m).padStart(2, '0')}-01`
    if (d > last) return out
    if (d >= first && (m - 1) % k === 0) out.push(d)
    if (++m > 12) { m = 1; y++ }
  }
}

/** Calendar steps from finest to coarsest. Months and years start in January so labels line up across charts. */
const CALENDAR: { unit: TickUnit; days: (first: string, last: string) => string[] }[] = [
  { unit: 'day', days: (a, b) => everyDays(a, b, 1) },
  { unit: 'day', days: (a, b) => everyDays(a, b, 2) },
  { unit: 'day', days: (a, b) => mondays(a, b, 1) },
  { unit: 'day', days: (a, b) => mondays(a, b, 2) },
  ...[1, 2, 3, 6].map((k) => ({ unit: 'month' as const, days: (a: string, b: string) => monthStarts(a, b, k) })),
  { unit: 'year', days: (a, b) => monthStarts(a, b, 12) },
]

/**
 * Round calendar dates to label along the x axis: the finest step that gives at least two and at most `maxTicks`.
 * A monthly series starts at month steps, since day or week labels would suggest data it does not have.
 */
export function timeTicks(first: string, last: string, maxTicks: number, finest: TickUnit = 'day'): TimeTicks {
  for (const step of CALENDAR.filter((c) => c.unit !== 'day' || finest === 'day')) {
    const days = step.days(first, last)
    if (days.length >= 2 && days.length <= maxTicks) return { days, unit: step.unit }
  }
  return { days: [first, last], unit: finest }
}

/**
 * The point a pointer at `fraction` of the plot's width points at, where 0 is the left edge and 1 the right.
 * A line answers with the point nearest in time. A step series answers with the decision in force on that
 * date, since the rate holds until the next one. Columns answer with the slot under the pointer.
 */
export function pointIndexAt(pts: Point[], fraction: number, mode: ChartMode): number {
  const f = Math.min(1, Math.max(0, fraction))
  if (mode === 'bars') return Math.min(pts.length - 1, Math.floor(f * pts.length))
  const t0 = time(pts[0]![0])
  const t = t0 + f * (time(pts[pts.length - 1]![0]) - t0)
  if (mode === 'step') {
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

export const ARROWS = { up: '▲', down: '▼', flat: '▬' } as const

/** Whether a move is good news, bad news, or neither. Color follows this, not the direction alone. */
export function deltaTone(c: Change, good: Good): 'good' | 'bad' | 'neutral' {
  const d = direction(c)
  if (good === null || d === 'flat') return 'neutral'
  return d === good ? 'good' : 'bad'
}
