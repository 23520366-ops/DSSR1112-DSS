import clsx from 'clsx'
import { useEffect, useMemo, useState } from 'react'
import { api, type WinnerMap } from '../api'
import { useStore } from '../store'
import { ErrorBox, PageHeader, Panel, Spinner, SupTag, Swatch, Toast, supColor, vn, vnPct } from '../ui'

const PRESETS = [
  { x: 'C2', y: 'C4', label: 'C2 × C4' },
  { x: 'C2', y: 'C11', label: 'C2 × C11' },
  { x: 'Kinh tế', y: 'Môi trường', label: 'Kinh tế × Môi trường' },
  { x: 'Kinh tế', y: 'Kỹ thuật', label: 'Kinh tế × Kỹ thuật' },
]

export default function WinnerMapPage() {
  const { meta, params, weights, setWeights, dataVersion } = useStore()
  const [ax, setAx] = useState('C2')
  const [ay, setAy] = useState('C4')
  const [showGap, setShowGap] = useState(true)
  const [map, setMap] = useState<WinnerMap | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [hover, setHover] = useState<{ r: number; c: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<{ msg: string; prev: Record<string, number> } | null>(null)

  const options = useMemo(() => {
    if (!meta) return []
    const act = params.active ?? []
    return [
      ...meta.groups.filter(g => meta.criteria.some(c => c.group === g && act.includes(c.code))).map(g => ({ v: g, l: `Nhóm ${g}` })),
      ...meta.criteria.filter(c => act.includes(c.code)).map(c => ({ v: c.code, l: `${c.code} · ${c.name}` })),
    ]
  }, [meta, params.active])
  const valid = useMemo(() => new Set(options.map(o => o.v)), [options])

  // trục đang chọn bị loại (ví dụ bỏ C2 ở trang Trọng số) thì chuyển sang lựa chọn hợp lệ đầu tiên
  useEffect(() => {
    if (!options.length) return
    let x = ax, y = ay
    if (!valid.has(x)) x = options.find(o => o.v !== y)?.v ?? options[0].v
    if (!valid.has(y) || y === x) y = options.find(o => o.v !== x)?.v ?? y
    if (x !== ax) setAx(x)
    if (y !== ay) setAy(y)
  }, [options, valid, ax, ay])

  const ready = valid.has(ax) && valid.has(ay) && ax !== ay
  useEffect(() => {
    if (!params.active?.length || !ready) return
    let live = true
    setBusy(true)
    setErr(null)
    api.winnerMap({ ...params, axis_x: ax, axis_y: ay, steps: 50, lo: 0, hi: 3 })
      .then(m => live && setMap(m)).catch(e => live && setErr(e.message)).finally(() => live && setBusy(false))
    return () => { live = false }
  }, [params, ax, ay, ready, dataVersion])

  const apply = (fx: number, fy: number) => {
    if (!map) return
    const prev = { ...weights }
    const next = { ...weights }
    for (const c of map.axis_x_idx) next[c] = (next[c] ?? 0) * fx
    for (const c of map.axis_y_idx) next[c] = (next[c] ?? 0) * fy
    const sum = (params.active ?? []).reduce((a, c) => a + (next[c] ?? 0), 0)
    if (sum <= 0) { setToast({ msg: 'Ô này đưa mọi trọng số về 0 nên không áp dụng được. Chọn ô khác.', prev }); return }
    setWeights(next)
    const zero = fx === 0 || fy === 0 ? '. Một trục bị nhân 0, bấm Hoàn tác để lấy lại' : ''
    setToast({ msg: `Đã áp dụng ${map.label_x} ×${vn(fx, 2)}, ${map.label_y} ×${vn(fy, 2)}${zero}`, prev })
  }

  if (!meta) return <Spinner />
  const lead = map ? map.share.indexOf(Math.max(...map.share)) : -1

  return (
    <div data-testid="page-map">
      <PageHeader step="Bước 3 · Lựa chọn · RQ2" title="Bản đồ vùng thắng"
        desc="Mỗi ô là một bộ trọng số: trục ngang nhân trọng số của tiêu chí (hoặc nhóm) thứ nhất, trục dọc nhân của tiêu chí thứ hai, từ 0 đến 3 lần; trọng số khác giữ nguyên rồi chuẩn hóa lại. Màu ô là hãng đứng nhất. Bấm một ô để áp dụng bộ trọng số đó." />

      <div className="panel px-4 py-3 mb-5 flex flex-wrap items-end gap-4">
        <label className="text-[12px] text-muted">Trục ngang
          <select value={ax} onChange={e => setAx(e.target.value)} data-testid="axis-x" className="field block mt-1 min-w-[230px]">
            {options.map(o => <option key={o.v} value={o.v} disabled={o.v === ay}>{o.l}</option>)}
          </select>
        </label>
        <label className="text-[12px] text-muted">Trục dọc
          <select value={ay} onChange={e => setAy(e.target.value)} data-testid="axis-y" className="field block mt-1 min-w-[230px]">
            {options.map(o => <option key={o.v} value={o.v} disabled={o.v === ax}>{o.l}</option>)}
          </select>
        </label>
        <div>
          <div className="text-[12px] text-muted mb-1">Cặp hay dùng</div>
          <div className="inline-flex rounded-md border border-line-strong overflow-clip">
            {PRESETS.map((p, k) => {
              const ok = valid.has(p.x) && valid.has(p.y)
              const on = ax === p.x && ay === p.y
              return (
                <button key={p.label} type="button" disabled={!ok} onClick={() => { setAx(p.x); setAy(p.y) }} aria-pressed={on}
                  className={clsx('h-9 px-3 text-[14px] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed', k > 0 && 'border-l border-line-strong',
                    on ? 'bg-accent-soft text-accent font-medium' : 'bg-surface hover:bg-surface-2')}>
                  {p.label}
                </button>
              )
            })}
          </div>
        </div>
        <label className="flex items-center gap-2 ml-auto cursor-pointer h-9"><input type="checkbox" checked={showGap} onChange={e => setShowGap(e.target.checked)} /> Làm nhạt ô sát nút</label>
      </div>

      {err && <div className="mb-4"><ErrorBox title="Không vẽ được bản đồ">{err}</ErrorBox></div>}
      {!map ? (err ? null : <Spinner />) : (
        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,620px)_1fr] gap-5 items-start">
          <Panel testid="winner-map" className={clsx(busy && 'opacity-70')}
            title={lead >= 0 ? `${map.suppliers[lead]} thắng ở ${vnPct(map.share[lead])} diện tích bản đồ` : 'Bản đồ vùng thắng'}
            subtitle={`${map.label_x.charAt(0).toUpperCase()}${map.label_x.slice(1)} × ${map.label_y}`}>
            <MapSvg map={map} showGap={showGap} hover={hover} setHover={setHover} onPick={(r, c) => apply(map.xs[c], map.ys[r])} />
            <div className="flex flex-wrap gap-4 mt-2 text-[12px] text-muted">
              {map.suppliers.map((s, i) => <span key={s} className="inline-flex items-center gap-1.5"><Swatch c={i} size={12} />{s}</span>)}
              <span className="ml-auto">Vòng tròn: trọng số hiện tại (×1; ×1)</span>
            </div>
          </Panel>
          <div className="space-y-5">
            <Panel testid="map-text" title="Đọc bản đồ">
              <p className="text-[16px] leading-relaxed">{map.text}</p>
            </Panel>
            <Panel flush title="Diện tích mỗi hãng thắng">
              <div className="px-4 pt-3">
                <div className="flex h-6 rounded-[2px] overflow-clip">
                  {map.suppliers.map((s, i) => map.share[i] > 0 && (
                    <div key={s} className="h-full" style={{ width: `${map.share[i] * 100}%`, background: supColor(i) }} title={`${s}: ${vnPct(map.share[i])}`} />
                  ))}
                </div>
              </div>
              <table className="data compact mt-2">
                <tbody>
                  {map.suppliers.map((s, i) => ({ s, i, v: map.share[i] })).sort((a, b) => b.v - a.v).map(x => (
                    <tr key={x.s}><td><SupTag code={x.s} i={x.i} /></td><td className="r">{vnPct(x.v)}</td></tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            <Panel title="Ô đang trỏ">
              {hover ? <HoverInfo map={map} r={hover.r} c={hover.c} />
                : <p className="text-muted">Rê chuột lên bản đồ để xem thứ hạng tại ô đó; bấm để áp dụng.</p>}
            </Panel>
          </div>
        </div>
      )}
      <Toast msg={toast?.msg ?? null} onClose={() => setToast(null)} action={toast ? { label: 'Hoàn tác', run: () => setWeights(toast.prev) } : undefined} />
    </div>
  )
}

function HoverInfo({ map, r, c }: { map: WinnerMap; r: number; c: number }) {
  const cc = map.cc[r][c]
  if (!cc || cc[0] === null) return <p className="text-muted">Ô này mọi trọng số đều bằng 0 nên không tính được.</p>
  const order = map.suppliers.map((s, i) => ({ s, i, v: cc[i] as number })).sort((a, b) => b.v - a.v)
  return (
    <div data-testid="hover-info">
      <div className="text-muted mb-1.5">{map.label_x.charAt(0).toUpperCase() + map.label_x.slice(1)} ×<b className="text-ink num">{vn(map.xs[c], 2)}</b> · {map.label_y} ×<b className="text-ink num">{vn(map.ys[r], 2)}</b></div>
      <table className="data compact">
        <tbody>
          {order.map((o, k) => <tr key={o.s}><td className="w-6 num text-muted">{k + 1}</td><td><SupTag code={o.s} i={o.i} /></td><td className="r">{vn(o.v)}</td></tr>)}
        </tbody>
      </table>
    </div>
  )
}

function MapSvg({ map, showGap, hover, setHover, onPick }: {
  map: WinnerMap; showGap: boolean; hover: { r: number; c: number } | null
  setHover: (h: { r: number; c: number } | null) => void; onPick: (r: number, c: number) => void
}) {
  const n = map.xs.length
  const cell = 9.6
  const W = n * cell, P = { l: 52, b: 44, t: 8, r: 10 }
  const lo = map.xs[0], hi = map.xs[n - 1]
  const toX = (v: number) => P.l + ((v - lo) / (hi - lo)) * W
  const toY = (v: number) => P.t + W - ((v - lo) / (hi - lo)) * W
  const ticks = [0, 0.5, 1, 1.5, 2, 2.5, 3].filter(t => t >= lo && t <= hi)
  const maxGap = 0.05
  const VW = W + P.l + P.r, VH = W + P.t + P.b
  return (
    <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full h-auto max-w-[min(540px,calc(100vh-230px))] block mx-auto" role="img"
      aria-label={`Bản đồ vùng thắng theo ${map.label_x} và ${map.label_y}`} onMouseLeave={() => setHover(null)}>
      {map.winner.map((row, r) => row.map((w, c) => {
        const g = map.rel_gap[r][c]
        // ô sát nút (chênh CC tương đối nhỏ) giảm độ đậm, không thêm màu mới
        const op = w < 0 ? 1 : showGap ? 0.35 + 0.65 * Math.min(1, (g ?? 0) / maxGap) : 1
        // trộn sẵn với màu nền (không dùng độ trong suốt) để các ô liền nhau không lộ vệt
        const fill = w < 0 ? 'var(--surface-2)' : op >= 1 ? supColor(w) : `color-mix(in srgb, ${supColor(w)} ${Math.round(op * 100)}%, var(--surface))`
        return (
          <rect key={`${r}-${c}`} x={P.l + c * cell} y={P.t + (n - 1 - r) * cell} width={cell + 0.5} height={cell + 0.5}
            style={{ fill, cursor: 'pointer' }} shapeRendering="crispEdges"
            onMouseEnter={() => setHover({ r, c })} onClick={() => onPick(r, c)} />
        )
      }))}
      {hover && <rect x={P.l + hover.c * cell} y={P.t + (n - 1 - hover.r) * cell} width={cell} height={cell} fill="none" stroke="var(--ink)" strokeWidth={1.5} pointerEvents="none" />}
      <rect x={P.l} y={P.t} width={W} height={W} fill="none" stroke="var(--line-strong)" />
      {ticks.map(t => (
        <g key={t}>
          <line x1={toX(t)} x2={toX(t)} y1={P.t + W} y2={P.t + W + 4} stroke="var(--line-strong)" />
          <text x={toX(t)} y={P.t + W + 16} fontSize={12} textAnchor="middle" fill="var(--muted)">×{t.toString().replace('.', ',')}</text>
          <text x={P.l - 7} y={toY(t) + 4} fontSize={12} textAnchor="end" fill="var(--muted)">×{t.toString().replace('.', ',')}</text>
        </g>
      ))}
      <line x1={toX(1)} x2={toX(1)} y1={P.t} y2={P.t + W} stroke="var(--ink)" strokeOpacity={0.3} strokeDasharray="3 3" pointerEvents="none" />
      <line y1={toY(1)} y2={toY(1)} x1={P.l} x2={P.l + W} stroke="var(--ink)" strokeOpacity={0.3} strokeDasharray="3 3" pointerEvents="none" />
      <circle cx={toX(1)} cy={toY(1)} r={6} fill="var(--surface)" stroke="var(--ink)" strokeWidth={2} pointerEvents="none" data-testid="current-marker" />
      <text x={P.l + W / 2} y={P.t + W + 36} fontSize={12} textAnchor="middle" fill="var(--ink)">Hệ số nhân trọng số {map.label_x}</text>
      <text transform={`translate(14, ${P.t + W / 2}) rotate(-90)`} fontSize={12} textAnchor="middle" fill="var(--ink)">Hệ số nhân trọng số {map.label_y}</text>
    </svg>
  )
}
