import clsx from 'clsx'
import { ArrowRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type SeekResult, type TFN } from '../api'
import { useStore } from '../store'
import { Button, CHART, Empty, ErrorBox, MiniTri, PageHeader, Panel, Spinner, SupTag, Term, TERMS, supColor, vn } from '../ui'

const t3 = (v: TFN | null) => v ? `(${v.map(x => x.toFixed(3).replace('.', ',')).join('; ')})` : '–'
const pctTxt = (p: number) => `${p > 0 ? '+' : ''}${p.toFixed(1).replace('.', ',')}%`

export default function GoalSeekPage() {
  const { meta, params, result, dataVersion } = useStore()
  const [sup, setSup] = useState('A2')
  const [crit, setCrit] = useState('C2')
  const [res, setRes] = useState<SeekResult | null>(null)
  const [all, setAll] = useState<SeekResult[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [busyAll, setBusyAll] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const topRef = useRef<HTMLDivElement>(null)

  const act = meta?.criteria.filter(c => (params.active ?? []).includes(c.code)) ?? []
  const leader = result?.order[0]

  // lựa chọn cũ không còn hợp lệ (loại tiêu chí, xóa hãng) thì chuyển sang lựa chọn hợp lệ
  useEffect(() => {
    if (!meta) return
    const codes = meta.suppliers.map(s => s.code)
    if (!codes.includes(sup)) setSup(codes.find(c => c !== leader) ?? codes[0] ?? '')
    if (act.length && !act.some(c => c.code === crit)) setCrit(act[0].code)
  }, [meta, act, sup, crit, leader])

  const run = async (s = sup, c = crit) => {
    setBusy(true); setErr(null)
    try { setRes(await api.goalSeek({ ...params, supplier: s, criterion: c })) }
    catch (e) { setErr((e as Error).message) }
    finally { setBusy(false) }
  }
  const runAll = async () => {
    setBusyAll(true); setErr(null)
    try { setAll((await api.goalSeekAll(params)).rows) }
    catch (e) { setErr((e as Error).message) }
    finally { setBusyAll(false) }
  }
  // khi trọng số hoặc dữ liệu đổi thì kết quả cũ không còn đúng
  useEffect(() => { setRes(null); setAll(null) }, [params, dataVersion])

  if (!meta) return <Spinner />
  const curve = res?.curve ? res.curve.t.map((t, k) => ({ t, ...Object.fromEntries(res.suppliers.map((s, i) => [s, res.curve!.cc[k][i]])) })) : []
  const ok = res && res.feasible && !res.already_first
  const chartTitle = res && ok && res.t !== null
    ? `${res.suppliers[res.alternative]} vượt ${res.suppliers[res.leader]} khi ${res.code ?? crit} dịch thêm t = ${vn(res.t, 3)}`
    : res && res.already_first ? `${res.suppliers[res.alternative]} đang đứng nhất` : `CC khi cải thiện dần ${res?.code ?? crit}`

  return (
    <div data-testid="page-goal" ref={topRef}>
      <PageHeader step="Bước 3 · Lựa chọn · RQ3" title="Máy đàm phán"
        desc={<><Term tip={TERMS.goal}>Goal seeking</Term>: chọn một hãng và một tiêu chí, hệ thống tính mức hãng đó cần cải thiện để lên hạng nhất. Cả ba số (l, m, u) dịch cùng một đoạn t theo hướng tốt hơn, không vượt thang đo; mỗi điểm thử đều chạy lại toàn bộ Fuzzy TOPSIS.</>} />

      <div className="panel px-4 py-3 mb-5 flex flex-wrap items-end gap-3">
        <label className="text-[12px] text-muted">Nhà cung cấp
          <select value={sup} onChange={e => setSup(e.target.value)} data-testid="seek-supplier" className="field block mt-1 min-w-[160px]">
            {meta.suppliers.map(s => <option key={s.code} value={s.code}>{s.code}{s.code === leader ? ' (đang nhất)' : ''}</option>)}
          </select>
        </label>
        <ArrowRight className="text-faint mb-2.5 hidden sm:block" size={16} />
        <label className="text-[12px] text-muted">Cải thiện tiêu chí
          <select value={crit} onChange={e => setCrit(e.target.value)} data-testid="seek-criterion" className="field block mt-1 min-w-[320px]">
            {act.map(c => <option key={c.code} value={c.code}>{c.code} · {c.name} ({c.type === 1 ? 'tăng điểm' : 'giảm điểm'})</option>)}
          </select>
        </label>
        <Button variant="primary" onClick={() => run()} disabled={busy || !sup || !crit} data-testid="seek-run">{busy ? 'Đang tìm…' : 'Tìm mức cần đạt'}</Button>
        <Button onClick={runAll} disabled={busyAll} data-testid="seek-all">{busyAll ? 'Đang quét…' : 'Quét mọi cặp hãng, tiêu chí'}</Button>
      </div>

      {err && <div className="mb-5"><ErrorBox title="Không tìm được">{err}</ErrorBox></div>}

      {res ? (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_1.15fr] gap-5 mb-5">
          <Panel testid="seek-result" title={ok ? `${res.suppliers[res.alternative]} cần cải thiện ${res.code ?? crit}` : 'Kết quả'}>
            {ok && res.pct_change_m !== null && (
              <div className="flex items-baseline gap-3 mb-2">
                <span className="text-[28px] font-semibold num">{pctTxt(res.pct_change_m)}</span>
                <span className="text-muted">so với giá trị giữa m hiện tại</span>
              </div>
            )}
            <p className={clsx('text-[16px] leading-relaxed', !res.feasible && 'text-bad')} data-testid="seek-text">{res.text}</p>
            {ok && res.new_tfn && (
              <>
                <table className="data compact mt-4">
                  <thead><tr><th></th><th className="r">Số mờ (l; m; u)</th><th></th></tr></thead>
                  <tbody>
                    <tr><td className="text-muted">Hiện tại</td><td className="r">{t3(res.original)}</td><td className="w-[140px]"><MiniTri v={res.original} w={130} h={22} /></td></tr>
                    <tr><td className="font-medium">Cần đạt</td><td className="r font-medium">{t3(res.new_tfn)}</td><td><MiniTri v={res.new_tfn} w={130} h={22} color={supColor(res.alternative)} /></td></tr>
                  </tbody>
                </table>
                <table className="data compact mt-4">
                  <thead><tr><th>Hãng</th><th className="r">CC hiện tại</th><th className="r">CC sau khi đạt</th><th className="r">Thay đổi</th></tr></thead>
                  <tbody>
                    {res.suppliers.map((s, i) => {
                      const d = (res.cc_after?.[i] ?? 0) - res.base_cc[i]
                      return (
                        <tr key={s}>
                          <td><SupTag code={s} i={i} /></td>
                          <td className="r">{vn(res.base_cc[i])}</td>
                          <td className="r font-medium">{vn(res.cc_after?.[i])}</td>
                          <td className={clsx('r', d > 1e-9 ? 'text-ok' : d < -1e-9 ? 'text-bad' : 'text-muted')}>{Math.abs(d) > 1e-9 ? `${d > 0 ? '+' : ''}${vn(d)}` : '0'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <p className="text-[12px] text-muted mt-2">Đây là mức vừa đủ vượt; khi đàm phán nên đặt cao hơn một chút để có khoảng an toàn.</p>
              </>
            )}
          </Panel>
          <Panel testid="seek-chart" title={chartTitle} info="Trục ngang: đoạn dịch t trên thang đo. Chỗ hai đường cắt nhau là lúc đổi hạng nhất.">
            <div className="h-[340px]">
              <ResponsiveContainer>
                <LineChart data={curve} margin={{ top: 16, right: 40, left: 4, bottom: 18 }}>
                  <CartesianGrid {...CHART.grid} />
                  <XAxis dataKey="t" type="number" domain={[0, 'dataMax']} tickFormatter={v => vn(Number(v), 2)} tick={CHART.axisTick} axisLine={{ stroke: 'var(--line-strong)' }} tickLine={false}
                    label={{ value: 'đoạn dịch t', position: 'insideBottom', offset: -6, fill: 'var(--muted)', fontSize: 12 }} />
                  <YAxis tickFormatter={v => vn(Number(v), 3)} tick={CHART.axisTick} domain={['auto', 'auto']} axisLine={false} tickLine={false} width={52} />
                  <Tooltip formatter={(v) => vn(Number(v), 5)} labelFormatter={v => `t = ${vn(Number(v), 3)}`} contentStyle={CHART.tooltip} />
                  {ok && res.t !== null && res.t > 0 && <ReferenceLine x={res.t} stroke="var(--ink)" strokeDasharray="4 4" label={{ value: `t = ${vn(res.t, 3)}`, fill: 'var(--ink)', fontSize: 12, position: 'insideTopLeft' }} />}
                  {res.suppliers.map((s, i) => {
                    const main = i === res.alternative || i === res.leader
                    return (
                      <Line key={s} dataKey={s} dot={false} stroke={supColor(i)} strokeWidth={main ? 2.5 : 1.25} strokeOpacity={main ? 1 : 0.7} isAnimationActive={false}>
                        <LabelList dataKey={s} content={(p) => {
                          const { x, y, index } = p as { x: number; y: number; index: number }
                          return index === curve.length - 1 ? <text x={x + 6} y={y + 4} fontSize={12} fontWeight={600} fill="var(--ink)">{s}</text> : null
                        }} />
                      </Line>
                    )
                  })}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      ) : !all && !busyAll && (
        <div className="panel mb-5">
          <Empty title="Chưa chạy lần tìm nào" icon={ArrowRight}>
            Chọn hãng và tiêu chí rồi bấm <b>Tìm mức cần đạt</b>. Ví dụ A2 với C2 (chi phí vận chuyển): A2 tốt ở nhiều tiêu chí nhưng phí vận chuyển cao.
          </Empty>
        </div>
      )}

      {all && (
        <Panel testid="seek-all-table" flush title={`${all.filter(r => r.feasible).length}/${all.length} cặp có thể lên hạng nhất bằng một tiêu chí`}
          subtitle="Xếp theo đoạn dịch t trên thang đo, từ nhỏ đến lớn; mỗi dòng chỉ cải thiện đúng một tiêu chí">
          <div className="overflow-auto scroll-thin max-h-[480px]">
            <table className="data">
              <thead><tr><th className="w-10">#</th><th>Hãng</th><th>Tiêu chí</th><th className="r">Hiện tại</th><th className="r">Cần đạt</th><th className="r">Mức cải thiện</th><th></th></tr></thead>
              <tbody>
                {all.filter(r => r.feasible).map((r, k) => (
                  <tr key={`${r.supplier}-${r.code}`}>
                    <td className="num text-muted">{k + 1}</td>
                    <td><SupTag code={r.supplier!} i={r.alternative} /></td>
                    <td><span className="font-medium">{r.code}</span> <span className="text-muted">{r.name}</span></td>
                    <td className="r text-muted">{t3(r.original)}</td>
                    <td className="r">{t3(r.new_tfn)}</td>
                    <td className="r font-medium">{r.pct_change_m !== null ? pctTxt(r.pct_change_m) : `t = ${vn(r.t, 3)}`}</td>
                    <td className="text-right"><Button variant="ghost" onClick={() => { setSup(r.supplier!); setCrit(r.code!); run(r.supplier!, r.code!); topRef.current?.scrollIntoView({ behavior: 'smooth' }) }}>Xem</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-[12px] text-muted px-4 py-2 border-t border-line">{all.filter(r => !r.feasible).length} cặp còn lại không lên được hạng nhất nếu chỉ cải thiện riêng tiêu chí đó.</p>
        </Panel>
      )}
      {busyAll && !all && <Spinner label="Đang quét mọi cặp hãng, tiêu chí…" />}
    </div>
  )
}
