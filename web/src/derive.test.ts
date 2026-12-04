import { describe, expect, it } from 'vitest'
import type { Point, Series } from './data'
import { DataError, parseDashboard } from './data'
import { chartMode, coversRange, deltaTone, direction, filterSeries, formatChange, formatPrecise, formatTick, geometry, latestChange, niceTicks, pointIndexAt, windowed } from './derive'
import { formatMonth } from './i18n'

const base = { group: 'fx', name: { th: 'ก', en: 'A' }, sub: { th: 'ข', en: 'B' }, source: { th: 'ค', en: 'C' }, decimals: 2 }
const mk = (over: Partial<Series> & { points: Point[] }): Series =>
  ({ id: 'x', unit: '', frequency: 'daily', change: 'pct', good: null, chart: 'line', ...base, ...over }) as Series

describe('latestChange', () => {
  it('reports a level as a percent change', () => {
    const c = latestChange(mk({ points: [['2026-01-01', 40], ['2026-01-02', 41]] }))
    expect(formatChange(c)).toBe('+2.50%')
  })

  it('reports a rate as a points difference with no percent sign', () => {
    const c = latestChange(mk({ unit: '%', change: 'diff', frequency: 'monthly', points: [['2026-01-01', 1.0], ['2026-02-01', 0.75]] }))
    expect(formatChange(c)).toBe('−0.25')
    expect(direction(c)).toBe('down')
  })

  it('reports a decision series by its last decision, not by the carried-forward point', () => {
    const c = latestChange(mk({
      unit: '%', change: 'diff', frequency: 'event',
      points: [['2024-01-01', 2.5], ['2025-06-01', 2.25], ['2025-11-01', 2.0], ['2026-11-25', 2.0]],
    }))
    expect(formatChange(c)).toBe('−0.25')
  })

  it('reports a balance that crosses zero as a difference, since a percent of a deficit means nothing', () => {
    const c = latestChange(mk({ change: 'diff', frequency: 'monthly', points: [['2026-08-01', -0.4], ['2026-09-01', 1.1]] }))
    expect(formatChange(c)).toBe('+1.50')
    expect(direction(c)).toBe('up')
  })

  it('calls a change that rounds to zero flat', () => {
    expect(direction({ value: 0.001, kind: 'pct' })).toBe('flat')
  })
})

describe('deltaTone', () => {
  const up = { value: 0.3, kind: 'diff' } as const
  const down = { value: -0.3, kind: 'diff' } as const

  it('calls a rise good where up is good news and bad where down is', () => {
    expect(deltaTone(up, 'up')).toBe('good')
    expect(deltaTone(up, 'down')).toBe('bad')
  })

  it('calls a fall good where down is good news, so falling unemployment is good', () => {
    expect(deltaTone(down, 'down')).toBe('good')
    expect(deltaTone(down, 'up')).toBe('bad')
  })

  it('makes no judgment on a series with no polarity, such as an exchange rate', () => {
    expect(deltaTone(up, null)).toBe('neutral')
    expect(deltaTone(down, null)).toBe('neutral')
  })

  it('calls a move that rounds to zero neutral whatever the polarity', () => {
    expect(deltaTone({ value: 0.001, kind: 'pct' }, 'up')).toBe('neutral')
  })
})

describe('windowed', () => {
  it('keeps the policy rate in force at the start of the window', () => {
    const s = mk({ unit: '%', change: 'diff', frequency: 'event', points: [['2023-01-01', 2.5], ['2026-01-10', 2.25], ['2026-11-25', 2.25]] })
    const pts = windowed(s, '6M')
    expect(pts[0]).toEqual(['2026-05-27', 2.25])
    expect(pts.at(-1)).toEqual(['2026-11-25', 2.25])
  })

  it('drops daily points older than the range', () => {
    const s = mk({ points: [['2025-01-01', 1], ['2026-06-01', 2], ['2026-11-25', 3]] })
    expect(windowed(s, '6M').map(([d]) => d)).toEqual(['2026-06-01', '2026-11-25'])
  })
})

describe('coversRange', () => {
  const monthly = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i): Point => {
      const m = from + i
      return [`${2023 + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12) + 1).padStart(2, '0')}-01`, 2]
    })

  it('says a series that starts mid-window does not cover 3Y, so the page does not claim three years', () => {
    const bond = mk({ frequency: 'monthly', change: 'diff', unit: '%', points: monthly(19, 46) })
    expect(bond.points[0]![0]).toBe('2024-07-01')
    expect(coversRange(bond, windowed(bond, '3Y'), '3Y')).toBe(false)
    expect(coversRange(bond, windowed(bond, '1Y'), '1Y')).toBe(true)
  })

  it('counts a monthly series with three full years as covering 3Y', () => {
    const cpi = mk({ frequency: 'monthly', points: monthly(1, 46) })
    expect(coversRange(cpi, windowed(cpi, '3Y'), '3Y')).toBe(true)
  })
})

describe('pointIndexAt', () => {
  const daily: Point[] = [['2026-01-01', 1], ['2026-01-02', 2], ['2026-01-11', 3]]

  it('picks the point nearest in time to where the pointer is', () => {
    expect(pointIndexAt(daily, 0.08, 'line')).toBe(1)
    expect(pointIndexAt(daily, 0.6, 'line')).toBe(2)
  })

  it('keeps the pointer on the chart when it runs past either end', () => {
    expect(pointIndexAt(daily, -0.4, 'line')).toBe(0)
    expect(pointIndexAt(daily, 1.7, 'line')).toBe(2)
  })

  it('reads a decision series as the rate in force, not the next decision', () => {
    const rate: Point[] = [['2026-01-01', 1.25], ['2026-02-01', 1.0], ['2026-12-31', 1.0]]
    expect(pointIndexAt(rate, 0.09, 'step')).toBe(1)
    expect(pointIndexAt(rate, 0.08, 'step')).toBe(0)
  })
})

describe('geometry marks', () => {
  it('gives one mark per data point, at its place on the chart', () => {
    const g = geometry([['2026-01-01', 1], ['2026-01-11', 3]], 100, 50, 0, 'step')
    expect(g.marks).toEqual([[0, 50], [100, 0]])
  })
})

describe('niceTicks', () => {
  const steps = (v: number[]) => v.slice(1).map((x, i) => Number((x - v[i]!).toPrecision(6)))
  const round = (step: number) => {
    const m = step / 10 ** Math.floor(Math.log10(step))
    return [1, 2, 2.5, 5].some((r) => Math.abs(m - r) < 1e-9)
  }

  it.each([
    [32.14, 33.81], [0.4512, 0.9874], [-2.37, 1.12], [-5.1, -0.2], [228.3, 251.7], [0, 100], [34.0374, 34.6],
  ])('covers %f..%f with 3 to 5 evenly spaced round values', (lo, hi) => {
    const { values } = niceTicks(lo, hi)
    expect(values.length).toBeGreaterThanOrEqual(3)
    expect(values.length).toBeLessThanOrEqual(5)
    expect(values[0]).toBeLessThanOrEqual(lo)
    expect(values.at(-1)).toBeGreaterThanOrEqual(hi)
    const s = steps(values)
    expect(new Set(s).size).toBe(1)
    expect(round(s[0]!)).toBe(true)
  })

  it('labels every tick with the decimals of its step and no raw extremes', () => {
    const t = niceTicks(32.14, 33.81)
    expect(t.values).toEqual([32, 32.5, 33, 33.5, 34])
    expect(t.values.map((v) => formatTick(v, t.decimals, ''))).toEqual(['32.0', '32.5', '33.0', '33.5', '34.0'])
    expect(formatTick(niceTicks(0.4512, 0.9874).values[1]!, niceTicks(0.4512, 0.9874).decimals, '%')).toBe('0.6%')
  })

  it('runs through zero on a range that crosses it, with no negative zero', () => {
    const t = niceTicks(-2.37, 1.12)
    expect(t.values).toContain(0)
    expect(t.values.map((v) => formatTick(v, t.decimals, '%'))).not.toContain('-0%')
    expect(t.values).toEqual([-2.5, 0, 2.5])
  })

  it('prefers the step that fits the data tightest, so a rate in quarter points reads in quarters', () => {
    expect(niceTicks(2, 2.5).values).toEqual([2, 2.25, 2.5])
  })

  it('gives a flat series a band around its value', () => {
    const t = niceTicks(2, 2)
    expect(t.values[0]).toBeLessThan(2)
    expect(t.values.at(-1)).toBeGreaterThan(2)
    expect(t.values).toContain(2)
    expect(niceTicks(0, 0).values).toContain(0)
  })
})

describe('columns', () => {
  const pts: Point[] = [['2026-01-01', 2], ['2026-02-01', -1], ['2026-03-01', 1]]

  it('start at the zero baseline, with negative values below it', () => {
    const g = geometry(pts, 90, 30, 0, 'bars')
    const r = (v: number) => Math.round(v * 1e6) / 1e6
    expect(r(g.zeroY!)).toBe(20)
    expect(g.bars.map((b) => [r(b.top), r(b.bottom), b.negative])).toEqual([[0, 20, false], [20, 30, true], [10, 20, false]])
  })

  it('sit in equal slots, one per point, and include zero even when every value is positive', () => {
    const g = geometry([['2026-01-01', 2], ['2026-02-01', 4]], 100, 40, 0, 'bars')
    expect(g.bars.map((b) => [b.x, b.slot])).toEqual([[25, 50], [75, 50]])
    expect(g.bars[0]!.bottom).toBe(40)
  })

  it('pick the slot under the pointer', () => {
    expect(pointIndexAt(pts, 0.5, 'bars')).toBe(1)
    expect(pointIndexAt(pts, 0.99, 'bars')).toBe(2)
    expect(pointIndexAt(pts, 1.5, 'bars')).toBe(2)
  })
})

describe('zero line', () => {
  it('appears on a line whose range crosses zero and not on one that stays above it', () => {
    expect(geometry([['2026-01-01', -1], ['2026-02-01', 3]], 100, 40, 0, 'line').zeroY).toBe(30)
    expect(geometry([['2026-01-01', 1], ['2026-02-01', 3]], 100, 40, 0, 'line').zeroY).toBeNull()
  })
})

describe('chartMode', () => {
  it('draws balances as bars, decisions as steps and everything else as a line', () => {
    expect(chartMode(mk({ chart: 'bars', frequency: 'monthly', points: [] }))).toBe('bars')
    expect(chartMode(mk({ frequency: 'event', points: [] }))).toBe('step')
    expect(chartMode(mk({ points: [] }))).toBe('line')
  })
})

describe('formatPrecise', () => {
  it('shows a value with every digit the data file keeps, and no padding zeros past the card decimals', () => {
    expect(formatPrecise(mk({ points: [], decimals: 2 }), 33.6464)).toBe('33.6464')
    expect(formatPrecise(mk({ points: [], decimals: 1 }), 162.35)).toBe('162.35')
    expect(formatPrecise(mk({ points: [], decimals: 2, unit: '%' }), 1)).toBe('1.00%')
  })
})

describe('formatMonth', () => {
  it('names a monthly value by its month, without a day it never had', () => {
    expect(formatMonth('2026-09-01', 'en')).toMatch(/^Sept? 2026$/)
    expect(formatMonth('2026-09-01', 'th')).toMatch(/ก\.ย\. 2569/)
  })
})

describe('geometry', () => {
  it('draws a series that never moved through the middle of the box, not along its floor', () => {
    const g = geometry([['2026-01-01', 1], ['2026-06-01', 1]], 100, 50, 0, 'line')
    expect(g.line).toBe('0.0,25.0 100.0,25.0')
  })

  it('places points by date, so a gap in time is a gap on the chart', () => {
    const g = geometry([['2026-01-01', 1], ['2026-01-02', 2], ['2026-01-11', 3]], 100, 50, 0, 'line')
    const xs = g.line.split(' ').map((p) => Number(p.split(',')[0]))
    expect(xs).toEqual([0, 10, 100])
  })
})

describe('filterSeries', () => {
  const all = [
    mk({ id: 'usd_thb', name: { th: 'ดอลลาร์สหรัฐ', en: 'US dollar' }, sub: { th: 'USD/THB · รายวัน', en: 'USD/THB · daily' }, points: [['2026-11-24', 32.7], ['2026-11-25', 32.74]] }),
    mk({ id: 'exports', group: 'ext', name: { th: 'มูลค่าส่งออก', en: 'Exports' }, sub: { th: 'พันล้านดอลลาร์ · รายเดือน', en: 'USD bn · monthly' }, points: [['2026-10-01', 27], ['2026-11-01', 28]] }),
  ]
  const ids = (group: string, query: string) => filterSeries(all, group, query).map((s) => s.id)

  it('keeps every group under "all" and only one group under a chip', () => {
    expect(ids('all', '')).toEqual(['usd_thb', 'exports'])
    expect(ids('ext', '')).toEqual(['exports'])
  })

  it('matches the Thai and the English name whichever language the page is in', () => {
    expect(ids('all', 'ส่งออก')).toEqual(['exports'])
    expect(ids('all', 'dollar')).toEqual(['usd_thb'])
  })

  it('matches the sub text and ignores case and surrounding spaces', () => {
    expect(ids('all', '  USD BN ')).toEqual(['exports'])
    expect(ids('all', 'รายวัน')).toEqual(['usd_thb'])
  })

  it('narrows a chip further rather than widening it', () => {
    expect(ids('ext', 'dollar')).toEqual([])
  })

  it('finds nothing when nothing matches', () => {
    expect(ids('all', 'เงินเฟ้อ')).toEqual([])
  })
})

describe('parseDashboard', () => {
  const good = {
    generated: '2026-11-25T18:00:00+07:00', source: 'live',
    groups: [{ id: 'fx', name: { th: 'ค่าเงิน', en: 'FX' } }],
    summary: [{ group: 'fx', th: 'ค่าเงินบาทแข็งค่า', en: 'The baht strengthened' }],
    series: [{ id: 'usd_thb', ...base, unit: '', frequency: 'daily', change: 'pct', good: null, chart: 'line', points: [['2026-11-24', 32.7], ['2026-11-25', 32.74]] }],
  }

  it('accepts the file build_data.py writes', () => {
    expect(parseDashboard(good).series[0]!.points).toHaveLength(2)
  })

  it('names the field when the shape is wrong', () => {
    const bad = structuredClone(good)
    bad.series[0]!.points[1] = ['2026-11-25', 'n/a'] as never
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.series[0].points[1][1] is not a number'))
  })

  it('rejects points out of date order', () => {
    const bad = structuredClone(good)
    bad.series[0]!.points.reverse()
    expect(() => parseDashboard(bad)).toThrow(/is not after the point before it/)
  })

  const meeting = { date: '2026-10-28', decision: { th: 'คงอัตรา', en: 'Held the rate' } }

  it('keeps the last meeting when a series has one, and leaves it out otherwise', () => {
    const withMeeting = { ...good, series: [{ ...good.series[0]!, meeting }] }
    expect(parseDashboard(withMeeting).series[0]!.meeting).toEqual(meeting)
    expect(parseDashboard(good).series[0]).not.toHaveProperty('meeting')
  })

  it('rejects a meeting date that is not YYYY-MM-DD, or a meeting with no decision text', () => {
    const badDate = { ...good, series: [{ ...good.series[0]!, meeting: { ...meeting, date: '2026/10/28' } }] }
    expect(() => parseDashboard(badDate)).toThrow(new DataError('data.series[0].meeting.date is not a YYYY-MM-DD date'))
    const noText = { ...good, series: [{ ...good.series[0]!, meeting: { date: '2026-10-28' } }] }
    expect(() => parseDashboard(noText)).toThrow(new DataError('data.series[0].meeting.decision is not an object'))
  })

  it('rejects a series that does not say how to measure its change', () => {
    const bad = { ...good, series: [{ ...good.series[0]!, change: 'pp' }] }
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.series[0].change "pp" is unknown'))
  })

  it('keeps which way is good news and the chart form', () => {
    const bars = { ...good, series: [{ ...good.series[0]!, good: 'up', chart: 'bars' }] }
    expect(parseDashboard(bars).series[0]).toMatchObject({ good: 'up', chart: 'bars' })
    expect(parseDashboard(good).series[0]).toMatchObject({ good: null, chart: 'line' })
  })

  it('rejects an unknown polarity or chart form, naming the field', () => {
    const badGood = { ...good, series: [{ ...good.series[0]!, good: 'better' }] }
    expect(() => parseDashboard(badGood)).toThrow(new DataError('data.series[0].good "better" is unknown'))
    const { good: _, ...noGood } = good.series[0]!
    expect(() => parseDashboard({ ...good, series: [noGood] })).toThrow(new DataError('data.series[0].good undefined is unknown'))
    const badChart = { ...good, series: [{ ...good.series[0]!, chart: 'pie' }] }
    expect(() => parseDashboard(badChart)).toThrow(new DataError('data.series[0].chart "pie" is unknown'))
  })

  it('keeps the summary line of each group in both languages', () => {
    expect(parseDashboard(good).summary).toEqual([{ group: 'fx', th: 'ค่าเงินบาทแข็งค่า', en: 'The baht strengthened' }])
  })

  it('rejects a summary line for a group that is not in groups', () => {
    const bad = { ...good, summary: [{ group: 'crypto', th: 'ก', en: 'A' }] }
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.summary[0].group "crypto" is not in groups'))
  })

  it('rejects a summary line that is missing a language', () => {
    const bad = { ...good, summary: [{ group: 'fx', th: 'ก' }] }
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.summary[0].en is not a string'))
  })

  it('rejects a file with no summary at all', () => {
    const { summary: _, ...bad } = good
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.summary is not a list'))
  })
})

describe('parseDashboard source', () => {
  it('requires each series to say where its data came from', () => {
    const bad = {
      generated: '2026-11-25T18:00:00+07:00', source: 'live',
      groups: [{ id: 'fx', name: { th: 'ค่าเงิน', en: 'FX' } }],
      summary: [],
      series: [{ id: 'usd_thb', group: 'fx', name: { th: 'ก', en: 'A' }, sub: { th: 'ข', en: 'B' }, decimals: 2, unit: '', frequency: 'daily', change: 'pct', good: null, chart: 'line', points: [['2026-11-24', 1], ['2026-11-25', 2]] }],
    }
    expect(() => parseDashboard(bad)).toThrow(new DataError('data.series[0].source is not an object'))
  })
})
