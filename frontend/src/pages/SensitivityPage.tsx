import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type DropResult, type ReversalRow } from '../api'
import { useStore } from '../store'
import { Badge, CHART, ErrorBox, OrderLine, PageHeader, Panel, Spinner, SupTag, Swatch, rangeStyle, supColor, vn, vnPct } from '../ui'

export default function SensitivityPage() {
  const { params, dataVersion } = useStore()
  const [drop, setDrop] = useState<DropResult | null>(null)
  const [rev, setRev] = useState<{ suppliers: string[]; rows: ReversalRow[] } | null>(null)
  const [mc, setMc] = useState<{ suppliers: string[]; win_share: number[]; mean_rank: number[] } | null>(null)
  const [mcErr, setMcErr] = useState<string | null>(null)
  const [spread, setSpread] = useState(0.2)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!params.active?.length) return
    let live = true
    setErr(null)
    Promise.all([api.dropOne(params), api.rankReversal(params)])
      .then(([d, r]) => { if (live) { setDrop(d); setRev(r) } })
      .catch(e => live && setErr(e.message))
    return () => { live = false }
  }, [params, dataVersion])

  useEffect(() => {
    if (!params.active?.length) return
    let live = true
    const t = setTimeout(() => api.monteCarlo({ ...params, spread, runs: 1000 })
      .then(m => { if (live) { setMc(m); setMcErr(null) } })
      .catch(e => live && setMcErr(e.message)), 200)
    return () => { live = false; clearTimeout(t) }
  }, [params, spread, dataVersion])

  if (err) return <ErrorBox title="Không chạy được phân tích độ nhạy">{err}</ErrorBox>
  if (!drop || !rev) return <Spinner />
  const sups = drop.suppliers
  const changed = drop.rows.filter(r => r.changed)
  const winChanged = changed.filter(r => r.winner_changed)

  const bump = [{ name: 'Gốc', ...Object.fromEntries(sups.map((s, i) => [s, drop.base_rank[i]])) },
    ...drop.rows.filter(r => !r.skipped).map(r => ({ name: `−${r.code}`, ...Object.fromEntries(sups.map((s, i) => [s, r.rank![i]])) }))]

  const dropTitle = changed.length
    ? `Bỏ ${joinOr(changed.map(r => r.code))} làm đổi thứ hạng`
    : 'Bỏ bất kỳ tiêu chí nào thứ hạng cũng không đổi'
  const bumpTitle = winChanged.length
    ? `Hạng nhất đổi khi bỏ ${joinOr(winChanged.map(r => `${r.code} (${r.order![0]} lên)`))}`
    : 'Hạng nhất giữ nguyên ở mọi lần bỏ tiêu chí'

  const sortedRev = [...rev.rows].sort((a, b) => sens(a) - sens(b))
  const top = sortedRev[0]
  const side = top ? nearest(top) : null
  const tornadoTitle = top && side && side.f !== null && side.s !== null
    ? `${top.code} nhạy nhất: nhân trọng số ×${vn(side.f, 2)} là ${rev.suppliers[side.s]} vượt lên`
    : 'Không tiêu chí nào làm đổi hạng nhất trong khoảng ×0 đến ×10'

  const mcW = mc ? mc.win_share.indexOf(Math.max(...mc.win_share)) : -1

  return (
    <div data-testid="page-sensitivity">
      <PageHeader step="Bước 3 · Lựa chọn" title="Phân tích độ nhạy"
        desc="Ba cách thử độ vững của kết quả: bỏ hẳn từng tiêu chí (cách bài báo làm), tăng giảm trọng số từng tiêu chí đến khi đổi hạng nhất, và cho mọi trọng số dao động ngẫu nhiên." />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <Panel testid="drop-table" flush title={dropTitle} subtitle={<>Gốc: {drop.base_order.join(' > ')}. Đã thử bỏ lần lượt {drop.rows.length} tiêu chí; đổi hạng ở <b className="text-ink" data-testid="changed-list">{changed.map(r => r.code).join(', ') || 'không tiêu chí nào'}</b></>}>
          <div className="overflow-auto scroll-thin max-h-[470px]">
            <table className="data compact">
              <thead><tr><th>Bỏ</th><th>Thứ hạng mới</th><th className="r">CC hạng 1</th><th></th></tr></thead>
              <tbody>
                {drop.rows.map(r => (
                  <tr key={r.code} data-testid={`drop-${r.code}`} className={clsx(!r.changed && 'text-muted')}>
                    <td className="font-medium" title={r.name}>{r.code}</td>
                    <td>{r.order ? <span className={clsx(!r.changed && 'opacity-60')}><OrderLine order={r.order} /></span> : 'bỏ qua'}<span className="sr-only">{r.order?.join(' > ')}</span></td>
                    <td className="r">{r.cc ? vn(Math.max(...r.cc)) : '–'}</td>
                    <td className="text-right">{r.winner_changed ? <Badge tone="warn">Đổi hạng nhất</Badge> : r.changed ? <Badge tone="neutral">Đổi hạng dưới</Badge> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel testid="bump-chart" title={bumpTitle} info="Hạng của từng hãng khi bỏ lần lượt từng tiêu chí; hai đường cắt nhau là chỗ đảo hạng.">
          <div className="h-[430px]">
            <ResponsiveContainer>
              <LineChart data={bump} margin={{ top: 8, right: 36, left: -18, bottom: 26 }}>
                <CartesianGrid {...CHART.grid} />
                <XAxis dataKey="name" tick={CHART.axisTick} angle={-45} textAnchor="end" interval={0} axisLine={{ stroke: 'var(--line-strong)' }} tickLine={false} />
                <YAxis reversed domain={[1, sups.length]} ticks={sups.map((_, i) => i + 1)} tick={CHART.axisTick} axisLine={false} tickLine={false} tickFormatter={v => `#${v}`} />
                <Tooltip contentStyle={CHART.tooltip} formatter={(v, n) => [`hạng ${v}`, n]} />
                {sups.map((s, i) => (
                  <Line key={s} type="linear" dataKey={s} stroke={supColor(i)} strokeWidth={2.5} isAnimationActive={false}
                    dot={{ r: 3, strokeWidth: 0, fill: supColor(i) }}>
                    <LabelList dataKey={s} content={(p) => {
                      const { x, y, index } = p as { x: number; y: number; index: number }
                      return index === bump.length - 1 ? <text x={x + 8} y={y + 4} fontSize={12} fontWeight={600} fill="var(--ink)">{s}</text> : null
                    }} />
                  </Line>
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-5 mt-5">
        <Panel testid="tornado" title={tornadoTitle}
          info="Nhân trọng số một tiêu chí với hệ số bao nhiêu thì hãng đứng nhất đổi (các trọng số khác chuẩn hóa lại). Thanh càng ngắn, tiêu chí càng nhạy. Màu thanh là hãng sẽ vượt lên; thanh xám là không đổi hạng trong khoảng ×0 đến ×10.">
          <Tornado rows={sortedRev} sups={rev.suppliers} lead={rev.rows[0]?.winner ?? -1} />
        </Panel>
        <Panel testid="monte-carlo" title={mc && mcW >= 0 ? `${mc.suppliers[mcW]} giữ hạng nhất ${vnPct(mc.win_share[mcW])} số lần` : 'Mô phỏng Monte Carlo'}
          info="Mỗi trọng số nhân ngẫu nhiên trong khoảng ±biên độ, lặp 1.000 lần, đếm số lần mỗi hãng đứng nhất.">
          <label className="flex items-center gap-3 mb-3">
            <span className="whitespace-nowrap text-muted">Biên độ ±</span><b className="num w-11">{Math.round(spread * 100)}%</b>
            <input type="range" min={0.05} max={0.6} step={0.05} value={spread} onChange={e => setSpread(Number(e.target.value))} aria-label="Biên độ dao động trọng số" style={rangeStyle(spread, 0.05, 0.6)} />
          </label>
          {mcErr ? <ErrorBox title="Không chạy được mô phỏng">{mcErr}</ErrorBox> : mc ? (
            <table className="data compact">
              <thead><tr><th>Hãng</th><th className="w-[45%]">Tỉ lệ đứng nhất</th><th className="r">%</th><th className="r">Hạng TB</th></tr></thead>
              <tbody>
                {mc.suppliers.map((s, i) => (
                  <tr key={s}>
                    <td><SupTag code={s} i={i} /></td>
                    <td><div className="h-2 bg-surface-2 rounded-[2px]"><div className="h-full rounded-[2px] transition-[width] duration-300" style={{ width: `${mc.win_share[i] * 100}%`, background: supColor(i) }} /></div></td>
                    <td className="r">{vnPct(mc.win_share[i])}</td>
                    <td className="r">{vn(mc.mean_rank[i], 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <Spinner />}
        </Panel>
      </div>
    </div>
  )
}

const joinOr = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} hoặc ${xs[xs.length - 1]}`

function Tornado({ rows, sups, lead }: { rows: ReversalRow[]; sups: string[]; lead: number }) {
  const MAXF = 10
  const span = Math.log10(MAXF)
  const pos = (f: number) => 50 + (Math.log10(Math.max(f, 0.1)) / span) * 50
  const f2 = (x: number) => x.toFixed(2).replace('.', ',')
  return (
    <div>
      {rows.map(r => {
        const hasLo = r.lower !== null, hasHi = r.upper !== null
        const lo = hasLo ? r.lower! : 0.1, hi = hasHi ? r.upper! : MAXF
        return (
          <div key={r.code} className="grid grid-cols-[40px_1fr_150px] items-center gap-3 py-[3px]" data-testid={`tornado-${r.code}`}>
            <span className="font-medium">{r.code}</span>
            <div className="relative h-3.5 bg-surface-2">
              <div className="absolute -top-1 -bottom-1 w-px bg-ink/50" style={{ left: '50%' }} />
              <div className="absolute inset-y-0 rounded-r-[2px]" style={{ left: `${pos(lo)}%`, width: `${50 - pos(lo)}%`, background: hasLo ? supColor(r.lower_winner ?? 0) : 'var(--line-strong)', opacity: hasLo ? 1 : 0.5 }} />
              <div className="absolute inset-y-0" style={{ left: '50%', width: `${pos(hi) - 50}%`, background: hasHi ? supColor(r.upper_winner ?? 0) : 'var(--line-strong)', opacity: hasHi ? 1 : 0.5 }} />
            </div>
            <span className="text-[12px] text-muted num">
              {hasLo ? <>×{f2(r.lower!)} → <b className="text-ink">{sups[r.lower_winner!]}</b></> : '–'}
              {' · '}
              {hasHi ? <>×{f2(r.upper!)} → <b className="text-ink">{sups[r.upper_winner!]}</b></> : 'không đổi'}
            </span>
          </div>
        )
      })}
      <div className="grid grid-cols-[40px_1fr_150px] gap-3 text-[12px] text-muted mt-1">
        <span /><div className="flex justify-between"><span>×0,1</span><span>×1 (hiện tại)</span><span>×10</span></div><span />
      </div>
      <div className="flex flex-wrap gap-3 text-[12px] text-muted mt-2">
        {sups.map((s, i) => i === lead ? null : <span key={s} className="inline-flex items-center gap-1.5"><Swatch c={i} />{s} vượt lên</span>)}
      </div>
    </div>
  )
}

const dLo = (r: ReversalRow) => r.lower !== null && r.lower > 0 ? Math.abs(Math.log10(r.lower)) : r.lower === 0 ? 50 : 99
const dHi = (r: ReversalRow) => r.upper !== null && r.upper > 0 ? Math.abs(Math.log10(r.upper)) : 99
function sens(r: ReversalRow) { return Math.min(dLo(r), dHi(r)) }
/** Phía (giảm hay tăng) gần ×1 hơn: hệ số và hãng vượt lên. */
function nearest(r: ReversalRow) {
  return dLo(r) <= dHi(r) ? { f: r.lower, s: r.lower_winner } : { f: r.upper, s: r.upper_winner }
}
