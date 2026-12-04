import { describe, expect, it } from 'vitest'
import type { Point, Series } from './data'
import { RANGES, coversRange, geometry, niceTicks, timeTicks, windowed } from './derive'
import { formatTimeTick } from './i18n'

const base = { group: 'fx', name: { th: 'ก', en: 'A' }, sub: { th: 'ข', en: 'B' }, source: { th: 'ค', en: 'C' }, decimals: 2 }
const mk = (over: Partial<Series> & { points: Point[] }): Series =>
  ({ id: 'x', unit: '', frequency: 'daily', change: 'pct', good: null, chart: 'line', ...base, ...over }) as Series

/** Trading days from `from` to `to`, Monday to Friday. */
function tradingDays(from: string, to: string): Point[] {
  const out: Point[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`); t += 86_400_000) {
    const d = new Date(t)
    if (d.getUTCDay() % 6 !== 0) out.push([d.toISOString().slice(0, 10), 30 + out.length / 100])
  }
  return out
}

describe('ranges', () => {
  it('offers one day, one week, one month, six months, one year and three years, in that order', () => {
    expect(Object.keys(RANGES)).toEqual(['1D', '1W', '1M', '6M', '1Y', '3Y'])
  })

  it('reads 1D on a weekday as the latest trading day against the day before', () => {
    const usd = mk({ points: tradingDays('2026-11-02', '2026-11-26') })
    const pts = windowed(usd, '1D')
    expect(pts.map(([d]) => d)).toEqual(['2026-11-25', '2026-11-26'])
    expect(coversRange(usd, pts, '1D')).toBe(true)
  })

  it('reads 1D on a Monday against Friday, and says "since Friday" rather than claiming one day', () => {
    const usd = mk({ points: tradingDays('2026-11-02', '2026-11-30') })
    const pts = windowed(usd, '1D')
    expect(pts.map(([d]) => d)).toEqual(['2026-11-27', '2026-11-30'])
    expect(coversRange(usd, pts, '1D')).toBe(false)
  })

  it('shows a week of daily data as that week', () => {
    const usd = mk({ points: tradingDays('2026-11-02', '2026-11-26') })
    const pts = windowed(usd, '1W')
    expect(pts[0]![0]).toBe('2026-11-19')
    expect(coversRange(usd, pts, '1W')).toBe(true)
  })

  it('does not call a monthly series one week, since its last two points are a month apart', () => {
    const cpi = mk({ frequency: 'monthly', points: [['2026-08-01', 1], ['2026-09-01', 2], ['2026-10-01', 3]] })
    const pts = windowed(cpi, '1W')
    expect(pts.map(([d]) => d)).toEqual(['2026-09-01', '2026-10-01'])
    expect(coversRange(cpi, pts, '1W')).toBe(false)
    expect(coversRange(cpi, windowed(cpi, '1M'), '1M')).toBe(true)
  })
})

describe('denser value ticks', () => {
  it.each([[32.14, 33.81], [-2.37, 1.12], [228.3, 251.7], [0.9956, 1.0012]])(
    'gives the large chart 4 to 9 round values over %f..%f', (lo, hi) => {
      const { values } = niceTicks(lo, hi, 9, 4)
      expect(values.length).toBeGreaterThanOrEqual(4)
      expect(values.length).toBeLessThanOrEqual(9)
      expect(values[0]).toBeLessThanOrEqual(lo)
      expect(values.at(-1)).toBeGreaterThanOrEqual(hi)
    })

  it('labels more values than the old three to five where the range allows it', () => {
    expect(niceTicks(32.14, 33.81, 9, 4).values).toEqual([32, 32.25, 32.5, 32.75, 33, 33.25, 33.5, 33.75, 34])
    expect(niceTicks(2, 2.5, 9, 4).values).toEqual([2, 2.1, 2.2, 2.3, 2.4, 2.5])
    expect(niceTicks(30.95, 37.4, 9, 4).values).toEqual([30, 31, 32, 33, 34, 35, 36, 37, 38])
  })
})

describe('timeTicks', () => {
  it('marks both days of a one-day range', () => {
    expect(timeTicks('2026-11-25', '2026-11-26', 6)).toEqual({ days: ['2026-11-25', '2026-11-26'], unit: 'day' })
  })

  it('marks every day of a week when there is room', () => {
    const t = timeTicks('2026-11-19', '2026-11-26', 10)
    expect(t.unit).toBe('day')
    expect(t.days).toHaveLength(8)
  })

  it('marks Mondays across a month', () => {
    const t = timeTicks('2026-10-27', '2026-11-26', 6)
    expect(t.unit).toBe('day')
    expect(t.days).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
  })

  it('marks month starts across a year, as many as fit', () => {
    const t = timeTicks('2025-11-26', '2026-11-26', 7)
    expect(t.unit).toBe('month')
    expect(t.days.length).toBeLessThanOrEqual(7)
    expect(t.days.length).toBeGreaterThanOrEqual(4)
    expect(t.days.every((d) => d.endsWith('-01'))).toBe(true)
    expect(t.days[0]! >= '2025-11-26' && t.days.at(-1)! <= '2026-11-26').toBe(true)
  })

  it('marks January and July across three years on a narrow chart', () => {
    const t = timeTicks('2023-11-26', '2026-11-26', 6)
    expect(t.days).toEqual(['2024-01-01', '2024-07-01', '2025-01-01', '2025-07-01', '2026-01-01', '2026-07-01'])
  })
})

describe('timeTicks for monthly data', () => {
  it('never labels days or weeks on a monthly series, which has no data between month starts', () => {
    expect(timeTicks('2026-09-01', '2026-10-01', 6, 'month')).toEqual({ days: ['2026-09-01', '2026-10-01'], unit: 'month' })
  })
})

describe('geometry x', () => {
  it('places a date on a line chart by time', () => {
    const g = geometry([['2026-01-01', 1], ['2026-01-11', 2]], 100, 50, 0, 'line')
    expect(g.x('2026-01-06')).toBe(50)
  })

  it('places a month start on a column chart at the centre of that month\'s column', () => {
    const pts: Point[] = [['2026-08-01', 1], ['2026-09-01', -1], ['2026-10-01', 2]]
    const g = geometry(pts, 90, 50, 0, 'bars')
    expect(g.x('2026-09-01')).toBe(g.bars[1]!.x)
  })
})

describe('formatTimeTick', () => {
  it('names a year tick by its number alone, in the Buddhist era in Thai', () => {
    expect(formatTimeTick('2026-01-01', 'year', 'th')).toBe('2569')
    expect(formatTimeTick('2026-01-01', 'year', 'en')).toBe('2026')
  })
})
