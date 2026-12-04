import { useEffect, useRef, useState } from 'react'
import type { Dashboard, Lang, Series } from '../data'
import type { Range } from '../derive'
import { chartMode, coversRange, formatChange, formatPrecise, formatValue, last, latestChange, rangeChange, windowed } from '../derive'
import type { Strings } from '../i18n'
import { formatDate, formatDay, formatTimeTick } from '../i18n'
import { Chart } from './Chart'
import { DeltaArrow, DeltaPill } from './Delta'

interface Props {
  data: Dashboard
  series: Series
  lang: Lang
  t: Strings
  range: Range
  onClose: () => void
}

export function Detail({ data, series: s, lang, t, range, onClose }: Props) {
  const card = useRef<HTMLElement>(null)
  const [table, setTable] = useState(false)
  // A link such as #policy_rate opens a card that can sit far down the page.
  useEffect(() => {
    card.current?.scrollIntoView({ block: 'nearest' })
  }, [])

  const pts = windowed(s, range)
  const change = rangeChange(s, pts)
  const move = latestChange(s)
  const values = pts.map(([, v]) => v)
  const group = data.groups.find((g) => g.id === s.group)
  const span = coversRange(s, pts, range) ? `${t.over} ${range}` : `${t.since} ${formatDay(s.frequency, pts[0]![0], lang)}`
  return (
    <article className={`card detail tint-${s.group}`} ref={card} aria-labelledby={`detail-${s.id}`}>
      <button className="icon-btn close" aria-label={t.close} onClick={onClose}>
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6 18 18M18 6 6 18" /></svg>
      </button>
      {group && <span className="tag">{group.name[lang]}</span>}
      <h4 id={`detail-${s.id}`}>{s.name[lang]}</h4>
      <p className="muted">{s.sub[lang]}</p>
      <p className="headline">
        <span className="num">{formatValue(s, last(s)[1])}</span>
        <DeltaPill change={change} good={s.good} period={span} t={t} />
      </p>
      <Chart key={range} points={pts} width={800} height={300} mode={chartMode(s)} axes unit={s.unit}
        label={`${s.name[lang]} ${formatChange(change)} ${span}. ${t.chartHint}`} format={(v) => formatPrecise(s, v)}
        formatDay={(d) => formatDay(s.frequency, d, lang)} formatTimeTick={(d, u) => formatTimeTick(d, u, lang)}
        finestTick={s.frequency === 'monthly' ? 'month' : 'day'} />
      <button className="chip table-toggle" aria-pressed={table} aria-controls={`table-${s.id}`}
        onClick={() => setTable(!table)}>{t.showTable}</button>
      {table && (
        <div className="table-wrap" id={`table-${s.id}`} tabIndex={0} role="region" aria-label={`${s.name[lang]} · ${t.showTable}`}>
          <table className="values">
            <thead><tr><th scope="col">{t.tableDate}</th><th scope="col">{t.tableValue}</th></tr></thead>
            <tbody>
              {[...pts].reverse().map(([d, v]) => (
                <tr key={d}><td>{formatDay(s.frequency, d, lang)}</td><td>{formatPrecise(s, v)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <dl className="statrow">
        <div className="stat"><dt>{t.latest}</dt><dd>{formatValue(s, last(s)[1])}</dd></div>
        <div className="stat"><dt>{t.lastMove}</dt><dd><DeltaArrow change={move} good={s.good} t={t} /> {formatChange(move)}</dd></div>
        <div className="stat"><dt>{t.high}</dt><dd>{formatValue(s, Math.max(...values))}</dd></div>
        <div className="stat"><dt>{t.low}</dt><dd>{formatValue(s, Math.min(...values))}</dd></div>
      </dl>
      {s.meeting && (
        <section className="meeting" aria-label={t.lastMeeting}>
          <p className="meeting-head"><span>{t.lastMeeting}</span><strong>{formatDate(s.meeting.date, lang)}</strong></p>
          <p className="decision">{s.meeting.decision[lang]}</p>
        </section>
      )}
      <p className="source">
        {t.asOf} {formatDay(s.frequency, last(s)[0], lang)} · {data.source === 'sample' ? t.sampleSource : `${t.sourceLabel} ${s.source[lang]}`}
        {s.meeting && data.source !== 'sample' && ` · ${t.meetingSource}`}
      </p>
    </article>
  )
}
