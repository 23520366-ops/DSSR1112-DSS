import clsx from 'clsx'
import { useMemo } from 'react'
import { useStore } from '../store'
import { AnimatedNumber, Button, ErrorBox, Note, PageHeader, Panel, Segmented, Spinner, SupTag, Term, TERMS, rangeStyle, supColor, vn, vnPct } from '../ui'

const COLS = 'grid grid-cols-[28px_minmax(0,1fr)_minmax(140px,240px)_64px] gap-x-3 items-center px-4'

export default function WeightsPage() {
  const { meta, weights, setWeights, active, setActive, mode, setMode, usePaperWeights, result, loading, error } = useStore()

  const norm = useMemo(() => {
    const s = active.reduce((a, c) => a + (weights[c] ?? 0), 0)
    const out: Record<string, number> = {}
    for (const c of active) out[c] = s > 0 ? (weights[c] ?? 0) / s : 0
    return out
  }, [weights, active])

  if (!meta) return <Spinner />
  const groups = meta.groups.map(g => ({ g, crits: meta.criteria.filter(c => c.group === g) }))
  const total = Object.values(norm).reduce((a, b) => a + b, 0)

  const setOne = (code: string, v: number) => setWeights({ ...weights, [code]: v })

  // kéo cả nhóm: giữ tỉ lệ bên trong nhóm, rồi chuẩn hóa toàn bộ về tổng 1
  const setGroupShare = (crits: string[], share: number) => {
    const act = crits.filter(c => active.includes(c))
    if (!act.length) return
    const s = Math.min(Math.max(share, 0), 0.95)
    const others = active.filter(c => !act.includes(c))
    const oSum = others.reduce((a, c) => a + (norm[c] ?? 0), 0)
    const gSum = act.reduce((a, c) => a + (norm[c] ?? 0), 0)
    const next = { ...weights }
    for (const c of act) next[c] = gSum > 0 ? (norm[c] ?? 0) * s / gSum : s / act.length
    for (const c of others) next[c] = oSum > 0 ? (norm[c] ?? 0) * (1 - s) / oSum : (1 - s) / Math.max(others.length, 1)
    setWeights(next)
  }

  const toggleActive = (code: string) => {
    if (active.includes(code)) { if (active.length > 1) setActive(active.filter(c => c !== code)) }
    else setActive(meta.criteria.map(c => c.code).filter(c => c === code || active.includes(c)))
  }
  const equal = () => {
    const w: Record<string, number> = {}
    meta.criteria.forEach(c => { w[c.code] = 1 / meta.criteria.length })
    setWeights(w); setActive(meta.criteria.map(c => c.code))
  }

  return (
    <div data-testid="page-weights">
      <PageHeader step="Bước 2 · Thiết kế" title="Trọng số tiêu chí"
        desc={<>Phân tích <Term tip={TERMS.whatif}>what-if</Term>: kéo thanh trượt, bảng xếp hạng bên phải tính lại ngay. Trọng số luôn được chuẩn hóa về tổng 100%; bỏ dấu chọn để loại một tiêu chí.</>}
        right={<>
          <Button onClick={usePaperWeights} data-testid="paper-weights">Trọng số bài báo</Button>
          <Button onClick={equal} data-testid="equal-weights">Chia đều</Button>
        </>} />

      {error && <div className="mb-4"><ErrorBox title="Không tính được với bộ trọng số này">{error}</ErrorBox></div>}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-5 items-start">
        <section className="panel overflow-clip">
          <div className={clsx(COLS, 'py-2 bg-surface-2 border-b border-line text-[12px] text-muted')}>
            <span /><span>Tiêu chí</span><span><Term tip={TERMS.weight}>Trọng số</Term></span><span className="text-right">Tỉ trọng</span>
          </div>
          {groups.map(({ g, crits }, gi) => {
            const share = crits.reduce((a, c) => a + (norm[c.code] ?? 0), 0)
            const anyOn = crits.some(c => active.includes(c.code))
            return (
              <div key={g} data-testid={`group-${gi}`} className="border-b border-line last:border-b-0">
                <div className={clsx(COLS, 'py-2')}>
                  <span />
                  <span className="font-semibold">Nhóm {g}</span>
                  <input type="range" min={0} max={0.9} step={0.005} value={share} aria-label={`Tỉ trọng cả nhóm ${g}`} disabled={!anyOn}
                    onChange={e => setGroupShare(crits.map(c => c.code), Number(e.target.value))} style={rangeStyle(share, 0, 0.9)} />
                  <span className="num text-right font-semibold">{vnPct(share)}</span>
                </div>
                {crits.map(c => {
                  const on = active.includes(c.code)
                  const v = weights[c.code] ?? 0
                  const max = Math.max(0.4, v)
                  return (
                    <div key={c.code} className={clsx(COLS, 'py-1.5 border-t border-line/60', !on && 'text-faint')}>
                      <input type="checkbox" checked={on} onChange={() => toggleActive(c.code)} data-testid={`active-${c.code}`} aria-label={`Dùng tiêu chí ${c.code}`} />
                      <span className="min-w-0 flex items-baseline gap-2">
                        <span className="font-medium w-8 shrink-0">{c.code}</span>
                        <span className={clsx('truncate', on && 'text-muted')} title={c.name}>{c.name}</span>
                        {c.type === -1 && <span className="text-[12px] text-muted shrink-0">chi phí</span>}
                      </span>
                      <input type="range" min={0} max={max} step={0.001} value={v} disabled={!on}
                        aria-label={`Trọng số ${c.code}`} data-testid={`slider-${c.code}`} style={rangeStyle(v, 0, max)}
                        onChange={e => setOne(c.code, Number(e.target.value))} />
                      <span className="num text-right">{on ? vnPct(norm[c.code] ?? 0) : 'loại'}</span>
                    </div>
                  )
                })}
              </div>
            )
          })}
          <div className="flex justify-between px-4 py-2 border-t border-line bg-surface-2">
            <span className="text-muted">{active.length}/{meta.criteria.length} tiêu chí đang dùng</span>
            <span className="num font-semibold" data-testid="weight-total">Tổng {vnPct(total, 0)}</span>
          </div>
        </section>

        <div className="space-y-5 xl:sticky xl:top-6">
          <Panel title="Xếp hạng hiện tại" right={loading ? <span className="text-[12px] text-muted">đang tính…</span> : null}>
            {result ? <Live /> : <Spinner />}
          </Panel>
          <Panel title="Nghiệm lý tưởng" info="Theo bài báo (pyFDM): phương án lý tưởng là (1; 1; 1), phương án kém nhất là (0; 0; 0). Cách thứ hai lấy điểm tốt nhất, kém nhất thực tế của các hãng ở từng tiêu chí.">
            <Segmented value={mode} onChange={setMode} testid="mode-switch" label="Cách đặt nghiệm lý tưởng"
              options={[{ value: 'paper', label: 'Theo bài báo' }, { value: 'dynamic', label: 'Lấy max/min' }]} />
            <p className="text-[12px] text-muted mt-2">
              {mode === 'paper' ? <><Term tip={TERMS.fpis}>FPIS</Term> = (1; 1; 1), <Term tip={TERMS.fnis}>FNIS</Term> = (0; 0; 0)</> : 'FPIS, FNIS lấy max, min theo từng cột'}
            </p>
          </Panel>
          <Note>Thử giảm trọng số <b>C2</b> (chi phí vận chuyển) để xem hãng nào vượt lên.</Note>
        </div>
      </div>
    </div>
  )
}

/** Bảng xếp hạng nhỏ, cập nhật mỗi lần kéo thanh trượt. */
function Live() {
  const { result: r } = useStore()
  if (!r) return null
  const rows = r.suppliers.map((s, i) => ({ s, i, cc: r.cc[i], rank: r.rank[i] })).sort((a, b) => a.rank - b.rank)
  const max = Math.max(...rows.map(x => x.cc), 1e-9)
  return (
    <div aria-live="polite">
      <div className="flex items-baseline justify-between mb-2">
        <span className="text-muted">Đề xuất</span>
        <b className="text-[20px] font-semibold flex items-center gap-2" data-testid="live-winner">
          <span className="inline-block w-3 h-3 rounded-[2px]" style={{ background: supColor(r.explanation.winner) }} />{r.order[0]}
        </b>
      </div>
      <table className="data compact">
        <tbody>
          {rows.map(x => (
            <tr key={x.s}>
              <td className="w-6 num text-muted">{x.rank}</td>
              <td className="w-12"><SupTag code={x.s} i={x.i} /></td>
              <td><div className="h-2 rounded-[2px] transition-[width] duration-300" style={{ width: `${(x.cc / max) * 100}%`, background: supColor(x.i) }} /></td>
              <td className="r w-[72px]"><AnimatedNumber value={x.cc} format={v => vn(v)} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
