import type { Lang, Series } from '../data'
import type { Range } from '../derive'
import { chartMode, coversRange, formatPrecise, formatValue, last, rangeChange, windowed } from '../derive'
import type { Strings } from '../i18n'
import { formatDay, formatMonth } from '../i18n'
import { Chart } from './Chart'
import { DeltaPill } from './Delta'

interface Props {
  series: Series
  lang: Lang
  t: Strings
  range: Range
  onOpen: (id: string) => void
}

export function Tile({ series: s, lang, t, range, onOpen }: Props) {
  const pts = windowed(s, range)
  const change = rangeChange(s, pts)
  const period = coversRange(s, pts, range) ? range : `${t.since} ${formatMonth(pts[0]![0], lang)}`
  return (
    <article className={`card tile tint-${s.group}`}>
      <h4><button className="tile-open" onClick={() => onOpen(s.id)}>{s.name[lang]}</button></h4>
      <p className="sub">{s.sub[lang]}</p>
      <p className="val">
        <span className="num">{formatValue(s, last(s)[1])}</span>
        <DeltaPill change={change} good={s.good} period={period} t={t} />
      </p>
      <Chart key={range} points={pts} width={300} height={70} mode={chartMode(s)}
        label={`${s.name[lang]}. ${t.chartHint}`} format={(v) => formatPrecise(s, v)}
        formatDay={(d) => formatDay(s.frequency, d, lang)} />
      <p className="foot">{t.asOf} {formatDay(s.frequency, last(s)[0], lang)}</p>
    </article>
  )
}
