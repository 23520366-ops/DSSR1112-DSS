import { Download, FileText, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, type Scenario } from '../api'
import { useStore } from '../store'
import { Button, CHART, Empty, ErrorBox, OrderLine, PageHeader, Panel, Spinner, Toast, buttonClass, supColor, vn } from '../ui'

const fmtDate = (iso: string) => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

export default function ScenariosPage() {
  const { meta, params, result, setWeights, setActive, setMode } = useStore()
  const [list, setList] = useState<Scenario[] | null>(null)
  const [name, setName] = useState('')
  const [sel, setSelRaw] = useState<number[]>(() => JSON.parse(sessionStorage.getItem('dss-sel') || '[]'))
  const setSel = (f: number[] | ((p: number[]) => number[])) => setSelRaw(prev => {
    const next = typeof f === 'function' ? f(prev) : f
    sessionStorage.setItem('dss-sel', JSON.stringify(next))
    return next
  })
  const [err, setErr] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = () => api.scenarios().then(l => {
    setList(l)
    // bỏ lựa chọn đã bị xóa; nếu chưa chọn gì thì chọn sẵn 2 kịch bản mới nhất
    setSel(prev => {
      const kept = prev.filter(id => l.some(x => x.id === id))
      return kept.length ? kept : l.slice(-2).map(x => x.id)
    })
  }).catch(e => setErr(e.message))
  useEffect(() => { load() }, [])

  const save = async () => {
    if (saving) return
    const n = name.trim() || `Kịch bản ${(list?.length ?? 0) + 1}`
    setSaving(true)
    try {
      const s = await api.saveScenario({ ...params, name: n })
      setName(''); setToast(`Đã lưu "${s.name}"`)
      await load()
      setSel(prev => (prev.includes(s.id) ? prev : [...prev, s.id]).slice(-3))
    } catch (e) { setErr((e as Error).message) }
    finally { setSaving(false) }
  }
  const del = async (s: Scenario) => {
    if (!window.confirm(`Xóa kịch bản "${s.name}"?`)) return
    try { await api.deleteScenario(s.id); setSel(x => x.filter(id => id !== s.id)); await load() }
    catch (e) { setErr((e as Error).message) }
  }
  const toggle = (id: number) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id].slice(-3))
  const applySc = (s: Scenario) => {
    const codes = meta?.criteria.map(c => c.code) ?? []
    setWeights(s.weights); setActive(s.active.filter(c => codes.includes(c))); setMode(s.mode as 'paper' | 'dynamic')
    setToast(`Đã áp dụng "${s.name}": trọng số và tiêu chí; loại tiêu chí giữ như hiện tại`)
  }

  if (!list) return err ? <ErrorBox title="Không tải được danh sách kịch bản">{err}</ErrorBox> : <Spinner label="Đang tải kịch bản…" />

  const chosen = list.filter(s => sel.includes(s.id))
  // ghép theo mã hãng, không theo vị trí (kịch bản có thể được lưu khi danh sách hãng khác)
  const sups = [...new Set(chosen.flatMap(s => s.suppliers))]
  const chart = chosen.map(s => ({ name: s.name, ...Object.fromEntries(sups.map(sup => { const i = s.suppliers.indexOf(sup); return [sup, i >= 0 ? s.cc[i] : null] })) }))
  const same = new Set(chosen.map(s => s.order[0])).size === 1
  const verdict = chosen.length < 2 ? '' : same
    ? `Cả ${chosen.length} kịch bản đều đề xuất ${chosen[0].order[0]}, CC từ ${vn(Math.min(...chosen.map(s => Math.max(...s.cc))))} đến ${vn(Math.max(...chosen.map(s => Math.max(...s.cc))))}`
    : `Các kịch bản cho đề xuất khác nhau: ${chosen.map(s => `${s.name} → ${s.order[0]} (${vn(Math.max(...s.cc))})`).join('; ')}`

  return (
    <div data-testid="page-scenarios">
      <PageHeader step="Bước 3 · Lựa chọn" title="Kịch bản"
        desc="Lưu bộ trọng số đang dùng thành kịch bản, so sánh tối đa 3 kịch bản cạnh nhau, xuất CSV hoặc PDF." />
      {err && <div className="mb-4"><ErrorBox title="Thao tác chưa thành công">{err}</ErrorBox></div>}

      <form className="panel px-4 py-3 mb-5 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); save() }}>
        <label className="text-[12px] text-muted flex-1 min-w-[260px] max-w-[440px]">Tên kịch bản
          <input value={name} onChange={e => setName(e.target.value)} placeholder="Ví dụ: Ưu tiên môi trường" data-testid="scenario-name" className="field block mt-1 w-full" />
        </label>
        <Button variant="primary" type="submit" disabled={saving} data-testid="scenario-save">{saving ? 'Đang lưu…' : 'Lưu kịch bản'}</Button>
        {result && <span className="text-muted h-9 flex items-center gap-2">Đang dùng: <OrderLine order={result.order} /> · {params.active?.length} tiêu chí</span>}
      </form>

      <div className="grid grid-cols-1 xl:grid-cols-[1.1fr_1fr] gap-5 items-start">
        <Panel testid="scenario-list" flush title={`Đã lưu (${list.length})`} subtitle="Đánh dấu tối đa 3 kịch bản để so sánh">
          {list.length === 0 ? (
            <Empty title="Chưa có kịch bản nào">Đặt trọng số ở màn Trọng số, đặt tên ở ô phía trên rồi bấm <b>Lưu kịch bản</b>.</Empty>
          ) : (
            <table className="data">
              <thead><tr><th className="w-8"></th><th>Kịch bản</th><th></th></tr></thead>
              <tbody>
                {list.map(s => (
                  <tr key={s.id} data-testid={`scenario-${s.id}`}>
                    <td><input type="checkbox" checked={sel.includes(s.id)} onChange={() => toggle(s.id)} aria-label={`So sánh ${s.name}`} /></td>
                    <td>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-[14px] mt-0.5">{s.order.join(' > ')}</div>
                      <div className="text-[12px] text-muted">{fmtDate(s.created_at)} · {s.active.length} tiêu chí · {s.mode === 'paper' ? 'theo bài báo' : 'max/min'}</div>
                    </td>
                    <td>
                      <div className="flex gap-1 justify-end">
                        <Button variant="ghost" onClick={() => applySc(s)} title="Áp dụng cho toàn ứng dụng">Áp dụng</Button>
                        <a href={`/api/export/${s.id}?format=csv`} className={buttonClass('ghost')} title="Xuất CSV"><Download size={15} strokeWidth={1.75} /> CSV</a>
                        <a href={`/api/export/${s.id}?format=pdf`} className={buttonClass('ghost')} data-testid={`pdf-${s.id}`} title="Xuất PDF"><FileText size={15} strokeWidth={1.75} /> PDF</a>
                        <Button variant="ghost" className="!text-bad hover:!bg-bad-bg" onClick={() => del(s)} aria-label={`Xóa ${s.name}`} title="Xóa"><Trash2 size={15} strokeWidth={1.75} /></Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel testid="scenario-compare" title={chosen.length < 2 ? 'So sánh kịch bản' : verdict}>
          {chosen.length < 2 ? <Empty title="Cần ít nhất 2 kịch bản">Đánh dấu 2 hoặc 3 kịch bản ở danh sách bên trái.</Empty> : (
            <>
              <div className="h-[280px]">
                <ResponsiveContainer>
                  <BarChart data={chart} margin={{ top: 18, right: 8, left: 0, bottom: 0 }} barGap={2}>
                    <CartesianGrid {...CHART.grid} />
                    <XAxis dataKey="name" tick={{ ...CHART.axisTick, fill: 'var(--ink)' }} axisLine={{ stroke: 'var(--line-strong)' }} tickLine={false} />
                    <YAxis tick={CHART.axisTick} tickFormatter={v => vn(Number(v), 3)} axisLine={false} tickLine={false} width={52} />
                    <Tooltip formatter={(v) => vn(Number(v))} contentStyle={CHART.tooltip} cursor={{ fill: 'var(--surface-2)' }} />
                    {sups.map(sup => (
                      <Bar key={sup} dataKey={sup} fill={supColor(sup)} isAnimationActive={false} radius={[2, 2, 0, 0]}>
                        <LabelList dataKey={sup} position="top" content={(p) => {
                          const { x, y, width } = p as { x: number; y: number; width: number }
                          return <text x={x + width / 2} y={y - 4} fontSize={12} textAnchor="middle" fill="var(--muted)">{sup}</text>
                        }} />
                      </Bar>
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <table className="data compact mt-3">
                <thead><tr><th>Kịch bản</th><th>Thứ hạng</th></tr></thead>
                <tbody>{chosen.map(s => <tr key={s.id}><td className="font-medium">{s.name}</td><td><OrderLine order={s.order} /></td></tr>)}</tbody>
              </table>
            </>
          )}
        </Panel>
      </div>
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  )
}
