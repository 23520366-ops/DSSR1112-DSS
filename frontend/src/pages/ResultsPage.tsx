import clsx from 'clsx'
import { ChevronRight, Printer } from 'lucide-react'
import { useState } from 'react'
import type { PageId } from '../App'
import type { EvalResult, TFN } from '../api'
import { useStore } from '../store'
import { AnimatedNumber, Badge, Button, ErrorBox, PageHeader, Panel, Spinner, Stat, SupTag, Swatch, Term, TERMS, supColor, vn, vnPct } from '../ui'

export default function ResultsPage({ go }: { go: (p: PageId) => void }) {
  const { result: r, error, loading, mode } = useStore()
  if (error) return <ErrorBox title="Không tính được kết quả">{error}</ErrorBox>
  if (!r) return <Spinner />
  const w = r.explanation.winner
  const second = r.explanation.runner_up
  const stab = r.stability.win_share[w]
  const close = r.explanation.rel_gap < 0.05

  return (
    <div data-testid="page-results" className={clsx(loading && 'opacity-80')}>
      <div className="print-only text-[12px] text-muted mb-2">
        Bản in kết quả · {new Date().toLocaleString('vi-VN')} · {r.criteria.length} tiêu chí · nghiệm lý tưởng {mode === 'paper' ? 'theo bài báo' : 'lấy max/min'}
      </div>
      <PageHeader step="Bước 3 · Lựa chọn" title="Kết quả xếp hạng"
        desc={<>Hãng có <Term tip={TERMS.cc}>hệ số gần CC</Term> cao nhất được đề xuất. Số liệu tính lại mỗi khi đổi trọng số hoặc dữ liệu.</>}
        right={<Button onClick={() => window.print()}><Printer size={15} strokeWidth={1.75} /> In kết quả</Button>} />

      {r.warnings.length > 0 && <div className="mb-4"><ErrorBox title="Cảnh báo dữ liệu">{r.warnings.join(' ')}</ErrorBox></div>}

      <div className="panel grid grid-cols-2 lg:grid-cols-4 divide-x divide-line mb-5">
        <Stat testid="kpi-winner" label="Đề xuất" value={<span className="flex items-center gap-2"><Swatch c={w} size={14} />{r.suppliers[w]}</span>}
          hint={r.supplier_names[w]} />
        <Stat testid="kpi-gap" label={`Hơn hạng hai (${r.suppliers[second]})`} tone={close ? 'warn' : undefined}
          value={<AnimatedNumber value={r.explanation.rel_gap * 100} format={v => `${v.toFixed(1).replace('.', ',')}%`} />}
          hint={close ? 'Chênh dưới 5%, nên xem độ nhạy' : `Chênh ${vn(r.explanation.gap)} điểm CC`} />
        <Stat testid="kpi-stability" label={<Term tip={TERMS.stability}>Giữ hạng nhất</Term>} tone={stab < 0.5 ? 'bad' : stab < 0.8 ? 'warn' : undefined}
          value={vnPct(stab)} hint={`${r.stability.runs.toLocaleString('vi-VN')} lần, trọng số dao động ±${Math.round(r.stability.spread * 100)}%`} />
        <Stat testid="kpi-paper" label="So với Bảng 3 bài báo"
          value={r.paper_match === null ? <span className="text-[20px] text-muted">Không áp dụng</span>
            : <Badge tone={r.paper_match ? 'ok' : 'bad'} className="text-[16px] px-2 py-0.5">{r.paper_match ? 'Khớp' : 'Lệch'}</Badge>}
          hint={r.paper_match === null ? 'Chỉ so khi dùng đúng cấu hình bài báo' : 'Thứ hạng A1 > A4 > A2 > A3'} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <Panel testid="cc-chart" title={`${r.suppliers[w]} dẫn đầu, hơn ${r.suppliers[second]} ${vnPct(r.explanation.rel_gap)}`}
          subtitle={<>Thứ hạng: <span className="text-ink font-medium">{r.order.join(' > ')}</span></>}>
          <CcBars r={r} />
        </Panel>
        <Panel testid="radar-chart" {...groupTitle(r)} info="Điểm trung bình sau chuẩn hóa (giá trị giữa m) của các tiêu chí trong nhóm; càng sang phải càng tốt.">
          <GroupDots r={r} />
        </Panel>
      </div>

      <Panel testid="explanation" title={`Vì sao ${r.suppliers[w]} đứng đầu`} className="mb-5">
        <p className="text-[16px] leading-relaxed max-w-[880px]">{r.explanation.text}</p>
        {r.pair_explanations.length > 0 && (
          <ul className="mt-2 space-y-0.5 text-[14px] text-muted list-disc pl-5">
            {r.pair_explanations.map((p, k) => <li key={k}>{p}</li>)}
          </ul>
        )}
        <ContribBars r={r} />
        <div className="mt-3 flex flex-wrap gap-1 items-center text-[14px] no-print">
          <span className="text-muted mr-1">{close ? 'Hai hãng đầu sát nhau, nên xem tiếp:' : 'Xem tiếp:'}</span>
          <Button variant="ghost" onClick={() => go('sensitivity')}>Độ nhạy</Button>
          <Button variant="ghost" onClick={() => go('map')}>Bản đồ vùng thắng</Button>
          <Button variant="ghost" onClick={() => go('goal')}>Máy đàm phán</Button>
        </div>
      </Panel>

      <Steps r={r} />
    </div>
  )
}

/** Thanh CC nằm ngang, ghi số ngay cạnh thanh, trục bắt đầu từ 0. */
function CcBars({ r }: { r: EvalResult }) {
  const rows = r.suppliers.map((s, i) => ({ s, i, cc: r.cc[i], rank: r.rank[i] })).sort((a, b) => a.rank - b.rank)
  const max = Math.max(...rows.map(x => x.cc), 1e-9)
  return (
    <div className="space-y-2.5 pt-1">
      {rows.map(x => (
        <div key={x.s} className="grid grid-cols-[44px_1fr_64px] items-center gap-3">
          <SupTag code={x.s} i={x.i} />
          <div className="h-5 bg-surface-2 rounded-[2px]">
            <div className="h-full rounded-[2px] transition-[width] duration-300" style={{ width: `${(x.cc / max) * 100}%`, background: supColor(x.i) }} />
          </div>
          <span className="num text-right"><AnimatedNumber value={x.cc} format={v => vn(v)} /></span>
        </div>
      ))}
      <p className="text-[12px] text-muted pt-1">Chiều dài thanh tỉ lệ với CC, bắt đầu từ 0.</p>
    </div>
  )
}

function groupTitle(r: EvalResult) {
  const w = r.explanation.winner
  const entries = Object.entries(r.radar)
  const leads = entries.filter(([, v]) => v.indexOf(Math.max(...v)) === w).map(([g]) => g)
  const title = leads.length
    ? `${r.suppliers[w]} cao nhất ở ${leads.length}/${entries.length} nhóm`
    : `${r.suppliers[w]} không dẫn nhóm nào nhưng đều ở mọi nhóm`
  return { title, subtitle: leads.length ? `Dẫn ở: ${leads.join(', ')}` : undefined }
}

/** Biểu đồ chấm: mỗi dòng một nhóm, mỗi chấm một hãng. */
function GroupDots({ r }: { r: EvalResult }) {
  const entries = Object.entries(r.radar)
  const all = entries.flatMap(([, v]) => v)
  const lo = Math.max(0, Math.floor(Math.min(...all) * 10) / 10)
  const hi = Math.min(1, Math.ceil(Math.max(...all) * 10) / 10) || 1
  const L = 92, R = 84, W = 520, rowH = 40
  const X = (v: number) => L + ((v - lo) / Math.max(hi - lo, 1e-9)) * (W - L - R)
  const H = entries.length * rowH + 26
  const ticks = Array.from({ length: Math.round((hi - lo) * 10) + 1 }, (_, k) => lo + k / 10).filter((_, k, a) => a.length <= 6 || k % 2 === 0)
  return (
    <div>
      <div className="flex flex-wrap gap-3 text-[12px] text-muted mb-1">
        {r.suppliers.map((s, i) => <span key={s} className="inline-flex items-center gap-1.5"><Swatch c={i} />{s}</span>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Điểm trung bình theo nhóm tiêu chí của từng hãng">
        {ticks.map(t => (
          <g key={t}>
            <line x1={X(t)} x2={X(t)} y1={4} y2={H - 22} stroke="var(--line)" />
            <text x={X(t)} y={H - 6} fontSize={12} textAnchor="middle" fill="var(--muted)">{t.toFixed(1).replace('.', ',')}</text>
          </g>
        ))}
        {entries.map(([g, v], k) => {
          const y = 4 + k * rowH + rowH / 2
          const best = v.indexOf(Math.max(...v))
          // Chấm trùng hoặc quá sát nhau thì xếp lệch lên/xuống để không che nhau.
          const dy = v.map(() => 0)
          const order = v.map((_, i) => i).sort((a, b) => v[a] - v[b])
          let lane = 0
          order.forEach((i, k) => {
            const prev = k > 0 ? order[k - 1] : -1
            lane = prev >= 0 && Math.abs(X(v[i]) - X(v[prev])) < 11 ? lane + 1 : 0
            dy[i] = lane === 0 ? 0 : (lane % 2 ? -8 : 8) * Math.ceil(lane / 2)
          })
          return (
            <g key={g}>
              <text x={0} y={y + 4} fontSize={14} fill="var(--ink)">{g}</text>
              <line x1={X(Math.min(...v))} x2={X(Math.max(...v))} y1={y} y2={y} stroke="var(--line-strong)" strokeWidth={2} />
              {v.map((x, i) => i === best ? null : <circle key={i} cx={X(x)} cy={y + dy[i]} r={6} fill={supColor(i)} stroke="var(--surface)" strokeWidth={1.5} />)}
              <circle cx={X(v[best])} cy={y + dy[best]} r={7} fill={supColor(best)} stroke="var(--surface)" strokeWidth={1.5} />
              <text x={W - R + 18} y={y + 4} fontSize={12} fill="var(--muted)" style={{ fontVariantNumeric: 'tabular-nums' }}>{r.suppliers[best]} {v[best].toFixed(2).replace('.', ',')}</text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** Đóng góp của từng tiêu chí vào chênh lệch CC giữa hai hãng đầu. */
function ContribBars({ r }: { r: EvalResult }) {
  const w = r.explanation.winner, s = r.explanation.runner_up
  const data = r.criteria.map((c, j) => ({ c, name: r.criteria_names[j], v: r.explanation.contrib[j] })).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 8)
  const max = Math.max(...data.map(d => Math.abs(d.v)), 1e-9)
  return (
    <div className="mt-4 pt-3 border-t border-line">
      <div className="text-[14px] font-medium mb-2">{data[0].c} tạo {data[0].v > 0 ? 'lợi thế' : 'bất lợi'} lớn nhất cho {r.suppliers[w]} so với {r.suppliers[s]} (chênh khoảng cách {data[0].v > 0 ? '+' : ''}{vn(data[0].v)})</div>
      <div className="grid grid-cols-[220px_1fr_1fr_76px] text-[12px] text-muted mb-1">
        <span /><span className="text-right pr-2">nghiêng về {r.suppliers[s]}</span><span className="pl-2">nghiêng về {r.suppliers[w]}</span><span />
      </div>
      <div>
        {data.map(d => (
          <div key={d.c} className="grid grid-cols-[220px_1fr_1fr_76px] text-[14px]">
            <span className="py-0.5 self-center truncate pr-2" title={d.name}><span className="font-medium">{d.c}</span> <span className="text-muted">{d.name}</span></span>
            <div className="flex justify-end items-center py-1 border-r border-line-strong">{d.v < 0 && <div className="h-4 rounded-l-[2px]" style={{ width: `${(-d.v / max) * 100}%`, background: supColor(s) }} />}</div>
            <div className="flex items-center py-1">{d.v > 0 && <div className="h-4 rounded-r-[2px]" style={{ width: `${(d.v / max) * 100}%`, background: supColor(w) }} />}</div>
            <span className="num text-right text-muted self-center">{d.v > 0 ? '+' : ''}{vn(d.v)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

const f = (x: number, d: number) => x.toFixed(d).replace('.', ',')
const t3 = (v: TFN, d = 3) => `(${v.map(x => f(x, d)).join('; ')})`

function Steps({ r }: { r: EvalResult }) {
  const [open, setOpen] = useState<number | null>(null)
  const n = r.criteria.length
  const steps = [
    { t: 'Chuẩn hóa tuyến tính', d: 'Lợi ích chia cho u lớn nhất của cột; chi phí lấy l nhỏ nhất của cột chia cho (u, m, l).', body: <TfnTable r={r} data={r.normalized} /> },
    { t: 'Nhân trọng số', d: 'Số mờ đã chuẩn hóa nhân trọng số (tổng trọng số = 1).', body: <TfnTable r={r} data={r.weighted} d={4} /> },
    { t: 'Nghiệm lý tưởng', d: r.mode === 'paper' ? 'Theo bài báo: FPIS = (1; 1; 1), FNIS = (0; 0; 0).' : 'FPIS, FNIS lấy max, min từng thành phần của cột.', body: (
      <table className="data compact"><thead><tr><th>Tiêu chí</th><th className="r"><Term tip={TERMS.fpis}>FPIS</Term></th><th className="r"><Term tip={TERMS.fnis}>FNIS</Term></th></tr></thead>
        <tbody>{r.criteria.map((c, j) => <tr key={c}><td>{c}</td><td className="r">{t3(r.fpis[j], 4)}</td><td className="r">{t3(r.fnis[j], 4)}</td></tr>)}</tbody></table>) },
    { t: 'Khoảng cách từng ô', d: 'd(a, b) = căn bậc hai của trung bình bình phương chênh lệch l, m, u.', body: (
      <table className="data compact"><thead><tr><th>Tiêu chí</th>{r.suppliers.map(s => <th key={s} className="r">{s}: d⁺ / d⁻</th>)}</tr></thead>
        <tbody>{r.criteria.map((c, j) => <tr key={c}><td>{c}</td>{r.suppliers.map((s, i) => <td key={s} className="r">{f(r.d_plus_ij[i][j], 4)} / {f(r.d_minus_ij[i][j], 4)}</td>)}</tr>)}</tbody></table>) },
    { t: 'Tổng khoảng cách D⁺, D⁻', d: `Cộng khoảng cách của ${n} tiêu chí đang dùng.`, body: (
      <table className="data compact"><thead><tr><th>Hãng</th><th className="r"><Term tip={TERMS.dplus}>D⁺</Term></th><th className="r"><Term tip={TERMS.dminus}>D⁻</Term></th></tr></thead>
        <tbody>{r.suppliers.map((s, i) => <tr key={s}><td><SupTag code={s} i={i} /></td><td className="r">{f(r.d_plus[i], 6)}</td><td className="r">{f(r.d_minus[i], 6)}</td></tr>)}</tbody></table>) },
    { t: 'Hệ số gần CC = D⁻ / (D⁺ + D⁻)', d: 'Xếp hạng theo CC giảm dần.', body: (
      <table className="data compact"><thead><tr><th>Hãng</th><th className="r"><Term tip={TERMS.cc}>CC</Term></th><th className="r">Hạng</th></tr></thead>
        <tbody>{r.suppliers.map((s, i) => <tr key={s}><td><SupTag code={s} i={i} /></td><td className="r font-medium">{f(r.cc[i], 6)}</td><td className="r">{r.rank[i]}</td></tr>)}</tbody></table>) },
  ]
  return (
    <Panel testid="steps" flush title="Các bước tính" subtitle="Mở từng bước để xem ma trận trung gian và kiểm tra lại bằng tay">
      <ol>
        {steps.map((s, k) => (
          <li key={k} className="border-b border-line last:border-b-0">
            <button onClick={() => setOpen(open === k ? null : k)} aria-expanded={open === k} data-testid={`step-${k + 1}`}
              className="w-full text-left flex items-center gap-3 px-4 py-2.5 cursor-pointer hover:bg-surface-2">
              <span className="num text-muted w-5">{k + 1}</span>
              <span className="font-medium w-[230px] shrink-0">{s.t}</span>
              <span className="text-muted flex-1 min-w-0">{s.d}</span>
              <ChevronRight size={16} className={clsx('text-muted shrink-0 transition-transform no-print', open === k && 'rotate-90')} />
            </button>
            {open === k && <div className="overflow-auto scroll-thin max-h-[420px] border-t border-line">{s.body}</div>}
          </li>
        ))}
      </ol>
    </Panel>
  )
}

function TfnTable({ r, data, d = 3 }: { r: EvalResult; data: TFN[][]; d?: number }) {
  return (
    <table className="data compact"><thead><tr><th>Tiêu chí</th>{r.suppliers.map(s => <th key={s} className="r">{s}</th>)}</tr></thead>
      <tbody>{r.criteria.map((c, j) => <tr key={c}><td>{c} {r.types[j] === -1 && <span className="text-muted text-[12px]">chi phí</span>}</td>{r.suppliers.map((s, i) => <td key={s} className="r">{t3(data[i][j], d)}</td>)}</tr>)}</tbody></table>
  )
}

