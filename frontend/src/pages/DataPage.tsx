import clsx from 'clsx'
import { Download, Plus, RotateCcw, Save, Trash2, Undo2, Upload } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, ApiError, type Issue } from '../api'
import { useStore } from '../store'
import { Button, ErrorBox, MiniTri, Note, PageHeader, Panel, Segmented, Spinner, Swatch, Term, TERMS, Toast, buttonClass, supColor } from '../ui'

type Num = number | null
type Draft = string[][][]

const toDraft = (m: Num[][][]): Draft => m.map(row => row.map(c => c.map(x => (x === null || x === undefined ? '' : String(x).replace('.', ',')))))
/** Đọc chuỗi người dùng gõ: chấp nhận dấu phẩy, ô trống là null, chuỗi không phải số là NaN. */
const parseCell = (s: string): number | null => {
  const t = s.trim().replace(',', '.')
  if (t === '') return null
  return /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : Number.NaN
}
const cellMsg = (nn: boolean, code?: string) =>
  nn ? 'Không phải số' : code === 'order' ? 'Cần l ≤ m ≤ u' : code === 'nan' ? 'Ô trống' : code === 'negative' ? 'Không được âm' : 'Giá trị không hợp lệ'

export default function DataPage() {
  const { meta, reloadMeta, bumpData } = useStore()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [saved, setSaved] = useState<string>('')
  const [issues, setIssues] = useState<Issue[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [msgErr, setMsgErr] = useState<string | null>(null)
  const [tab, setTab] = useState<'matrix' | 'dict'>('matrix')
  const [adding, setAdding] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const load = useCallback(async () => {
    try {
      const r = await api.ratings()
      setDraft(toDraft(r.matrix))
      setSaved(JSON.stringify(r.matrix))
      setIssues([]); setLoadErr(null)
    } catch (e) { setLoadErr((e as Error).message) }
  }, [])
  useEffect(() => { load() }, [load, meta?.suppliers.length])

  const parsed = useMemo(() => draft?.map(row => row.map(c => c.map(parseCell))) ?? null, [draft])
  // ô gõ không phải số: báo ngay ở máy, không gửi lên máy chủ
  const notNumber = useMemo(() => {
    const s = new Set<string>()
    parsed?.forEach((row, i) => row.forEach((c, j) => { if (c.some(x => x !== null && Number.isNaN(x))) s.add(`${i}-${j}`) }))
    return s
  }, [parsed])
  const clean = useMemo(() => parsed?.map(row => row.map(c => c.map(x => (x !== null && Number.isNaN(x) ? null : x)))) ?? null, [parsed])

  useEffect(() => {
    if (!clean) return
    const t = setTimeout(async () => {
      try { setIssues((await api.validateRatings(clean)).issues) } catch { /* kiểm tra lại khi lưu */ }
    }, 250)
    return () => clearTimeout(t)
  }, [clean])

  const dirty = clean !== null && JSON.stringify(clean) !== saved
  const issueAt = useMemo(() => {
    const m = new Map<string, Issue[]>()
    for (const i of issues) if (i.row !== null && i.col !== null) {
      const k = `${i.row}-${i.col}`
      m.set(k, [...(m.get(k) ?? []), i])
    }
    return m
  }, [issues])
  const nIssues = issues.length + notNumber.size

  if (loadErr) return <ErrorBox title="Không tải được bảng điểm" action={<Button onClick={load}>Tải lại</Button>}>{loadErr}</ErrorBox>
  if (!meta || !draft || !clean) return <Spinner label="Đang tải dữ liệu…" />

  const setCell = (i: number, j: number, k: number, raw: string) => {
    setDraft(prev => prev!.map((row, ii) => ii !== i ? row : row.map((c, jj) => jj !== j ? c : c.map((x, kk) => (kk === k ? raw : x)))))
  }

  const run = async (fn: () => Promise<void>) => {
    try { setMsgErr(null); await fn() } catch (e) {
      const err = e as ApiError
      if (err.issues?.length) setIssues(err.issues)
      setMsgErr(`${err.message}${err.issues?.length ? ': ' + err.issues.slice(0, 3).map(i => i.message).join('; ') : ''}`)
    }
  }
  const save = () => run(async () => {
    await api.saveRatings(clean)
    setSaved(JSON.stringify(clean)); setDraft(toDraft(clean))
    setToast('Đã lưu. Kết quả đã tính lại theo dữ liệu mới'); bumpData()
  })
  const reset = () => run(async () => {
    if (!window.confirm('Khôi phục toàn bộ dữ liệu gốc của bài báo? Các chỉnh sửa và nhà cung cấp thêm mới sẽ mất.')) return
    await api.resetData(); await reloadMeta(); await load(); bumpData()
    setToast('Đã khôi phục dữ liệu gốc của bài báo')
  })
  const onImport = (f: File) => run(async () => {
    const r = await api.importCsv(await f.text())
    await load(); bumpData()
    setToast(`Đã nhập ${r.rows} dòng từ ${f.name}`)
  })
  const delSupplier = (code: string) => run(async () => {
    if (!window.confirm(`Xóa nhà cung cấp ${code} cùng toàn bộ điểm của hãng này?`)) return
    await api.deleteSupplier(code); await reloadMeta(); await load(); bumpData()
    setToast(`Đã xóa ${code}`)
  })

  const sups = meta.suppliers
  const crits = meta.criteria
  // vị trí ô lỗi kiểu bảng tính: cột theo hãng, dòng theo tiêu chí
  const where = (i: number, j: number) => `Ô ${crits[j]?.code ?? `dòng ${j + 1}`} · ${sups[i]?.code ?? `cột ${i + 1}`}`
  const issueList = [
    ...[...notNumber].map(k => { const [i, j] = k.split('-').map(Number); return `${where(i, j)}: không phải số, nhập dạng 0,5 hoặc 0.5` }),
    ...issues.map(x => x.message),
  ]

  return (
    <div data-testid="page-data">
      <PageHeader step="Bước 1 · Tìm hiểu" title="Dữ liệu đánh giá"
        desc={<>Mỗi ô là một <Term tip={TERMS.tfn}>số mờ (l; m; u)</Term> trên thang 0–1. Gõ được cả dấu phẩy lẫn dấu chấm; ô sai được đánh dấu và nút Lưu khóa cho tới khi sửa xong.</>}
        right={<Segmented value={tab} onChange={setTab} testid="data-tabs" label="Chế độ xem"
          options={[{ value: 'matrix', label: 'Ma trận mờ' }, { value: 'dict', label: 'Từ điển tiêu chí' }]} />} />

      {tab === 'matrix' ? (
        <>
          <div className="flex flex-wrap gap-2 mb-4">
            <Button variant="primary" onClick={save} disabled={!dirty || nIssues > 0} data-testid="save-data"><Save size={15} strokeWidth={1.75} /> Lưu</Button>
            <Button onClick={() => { setDraft(toDraft(JSON.parse(saved))); setMsgErr(null) }} disabled={!dirty}><Undo2 size={15} strokeWidth={1.75} /> Hủy sửa</Button>
            <span className="w-px bg-line mx-1" />
            <Button onClick={() => setAdding(a => !a)} aria-expanded={adding}><Plus size={15} strokeWidth={1.75} /> Thêm hãng</Button>
            <Button onClick={() => fileRef.current?.click()}><Upload size={15} strokeWidth={1.75} /> Nhập CSV</Button>
            <a href="/api/export/ratings.csv" className={buttonClass('secondary')}><Download size={15} strokeWidth={1.75} /> Xuất CSV</a>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = '' }} />
            <Button variant="danger" onClick={reset} data-testid="reset-data" className="ml-auto"><RotateCcw size={15} strokeWidth={1.75} /> Về dữ liệu gốc</Button>
          </div>
          {adding && <AddSupplier onCancel={() => setAdding(false)} onDone={async code => { setAdding(false); await reloadMeta(); await load(); bumpData(); setToast(`Đã thêm ${code}. Sửa điểm trong bảng rồi bấm Lưu`) }} existing={sups.map(s => s.code)} />}
          {msgErr && <div className="mb-4"><ErrorBox title="Chưa lưu được">{msgErr}</ErrorBox></div>}
          {nIssues > 0 && (
            <div className="mb-4" data-testid="data-issues">
              <ErrorBox title={`${nIssues} ô cần sửa trước khi lưu`}>
                <ul className="list-disc pl-5">
                  {issueList.slice(0, 5).map((m, k) => <li key={k}>{m}</li>)}
                </ul>
                {issueList.length > 5 && <div className="text-muted">và {issueList.length - 5} ô khác (đánh dấu đỏ trong bảng)</div>}
              </ErrorBox>
            </div>
          )}
          <section className="panel overflow-clip">
            <div className="overflow-auto scroll-thin max-h-[calc(100vh-260px)]">
              <table className="data compact" data-testid="matrix-table">
                <thead>
                  <tr>
                    <th className="min-w-[210px] sticky left-0 z-[2]">Tiêu chí</th>
                    {sups.map(s => (
                      <th key={s.code} className="min-w-[200px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 text-ink font-semibold text-[14px]"><Swatch c={s.code} />{s.code}<span className="font-normal text-muted text-[12px]">{s.location}</span></span>
                          {sups.length > 2 && <button aria-label={`Xóa ${s.code}`} title={`Xóa ${s.code}`} onClick={() => delSupplier(s.code)} className="text-muted hover:text-bad cursor-pointer w-9 h-9 grid place-items-center rounded hover:bg-bad-bg"><Trash2 size={14} strokeWidth={1.75} /></button>}
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {crits.map((c, j) => (
                    <tr key={c.code}>
                      <td className="sticky left-0 bg-surface z-[1] border-r border-line">
                        <div className="text-[14px]"><span className="font-medium">{c.code}</span> <span className="text-muted">{c.name}</span></div>
                        <div className="text-[12px] text-muted">{c.group} · {c.type === 1 ? 'lợi ích' : 'chi phí'}</div>
                      </td>
                      {sups.map((s, i) => {
                        const cell = draft[i]?.[j] ?? ['', '', '']
                        const num = clean[i]?.[j] ?? [null, null, null]
                        const bad = issueAt.get(`${i}-${j}`)
                        const nn = notNumber.has(`${i}-${j}`)
                        const isBad = !!bad || nn
                        return (
                          <td key={s.code} className={clsx(isBad && '!bg-bad-bg')} title={bad?.map(b => b.message).join('\n')} data-testid={`cell-${i}-${j}`}>
                            <div className="flex items-center gap-1">
                              {[0, 1, 2].map(k => (
                                <input key={k} aria-label={`${s.code} ${c.code} ${'lmu'[k]}`} value={cell[k]} aria-invalid={isBad || undefined}
                                  onChange={e => setCell(i, j, k, e.target.value)} inputMode="decimal"
                                  className={clsx('num w-[50px] h-7 text-[12px] text-right rounded border px-1 bg-transparent outline-none hover:border-line-strong hover:bg-surface focus:bg-surface focus:border-accent focus:ring-2 focus:ring-accent-soft', isBad ? 'border-bad' : 'border-transparent')} />
                              ))}
                              <MiniTri v={num.map(x => x ?? 0) as [number, number, number]} w={34} color={supColor(s.code)} />
                            </div>
                            {isBad && <div className="text-[12px] text-bad mt-0.5">{cellMsg(nn, bad?.[0].code)}</div>}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : (
        <Dictionary onError={setMsgErr} />
      )}
      <Toast msg={toast} onClose={() => setToast(null)} />
    </div>
  )
}

function AddSupplier({ onDone, onCancel, existing }: { onDone: (code: string) => void; onCancel: () => void; existing: string[] }) {
  // gợi ý mã mới = số lớn nhất hiện có + 1 (tránh trùng sau khi đã xóa một hãng ở giữa)
  const next = Math.max(0, ...existing.map(c => Number(c.replace(/\D/g, '')) || 0)) + 1
  const [code, setCode] = useState(`A${next}`)
  const [name, setName] = useState('')
  const [loc, setLoc] = useState('')
  const [err, setErr] = useState('')
  const dup = existing.includes(code.trim())
  const submit = async () => {
    if (!code.trim()) { setErr('Nhập mã hãng, ví dụ A5'); return }
    if (dup) { setErr(`Mã ${code.trim()} đã có, chọn mã khác`); return }
    try { await api.addSupplier(code.trim(), name.trim() || `Nhà cung cấp ${code}`, loc.trim()); onDone(code.trim()) }
    catch (e) { setErr((e as Error).message) }
  }
  return (
    <Panel className="mb-4" title="Thêm nhà cung cấp" subtitle="Điểm ban đầu của mọi tiêu chí là (0,5; 0,5; 0,5); sửa lại trong bảng rồi bấm Lưu">
      <form className="flex flex-wrap gap-3 items-end" onSubmit={e => { e.preventDefault(); submit() }}>
        <label className="text-[12px] text-muted">Mã
          <input value={code} onChange={e => { setCode(e.target.value); setErr('') }} className={clsx('field block mt-1 w-24', (dup || err) && 'border-bad')} aria-invalid={dup || undefined} />
        </label>
        <label className="text-[12px] text-muted">Tên
          <input value={name} onChange={e => setName(e.target.value)} className="field block mt-1 w-60" placeholder={`Nhà cung cấp ${code}`} />
        </label>
        <label className="text-[12px] text-muted">Địa điểm
          <input value={loc} onChange={e => setLoc(e.target.value)} className="field block mt-1 w-44" />
        </label>
        <Button variant="primary" type="submit">Thêm</Button>
        <Button onClick={onCancel}>Đóng</Button>
        {(err || dup) && <span className="text-bad text-[14px] basis-full" role="alert">{err || `Mã ${code.trim()} đã có, chọn mã khác`}</span>}
      </form>
    </Panel>
  )
}

function Dictionary({ onError }: { onError: (m: string) => void }) {
  const { meta, reloadMeta, bumpData } = useStore()
  if (!meta) return null
  const toggle = async (code: string, t: 1 | -1) => {
    try { await api.setCriterionType(code, t); await reloadMeta(); bumpData() }
    catch (e) { onError((e as Error).message) }
  }
  return (
    <div className="space-y-4" data-testid="criteria-dict">
      <Note>C6–C9 giữ nguyên mã vì bài báo không nêu tên. Loại của C13 là giả thuyết của nhóm; đổi loại ở đây thì toàn bộ kết quả tính lại.</Note>
      <section className="panel overflow-clip">
        <table className="data">
          <thead><tr><th className="w-14">Mã</th><th>Tên tiêu chí</th><th>Nhóm</th><th className="w-[150px]"><Term tip={TERMS.ctype}>Loại tiêu chí</Term></th><th className="r w-[110px]">Trọng số bài báo</th><th>Mô tả</th></tr></thead>
          <tbody>
            {meta.criteria.map(c => (
              <tr key={c.code}>
                <td className="font-medium">{c.code}</td>
                <td>{c.name}</td>
                <td className="text-muted whitespace-nowrap">{c.group}</td>
                <td>
                  <select value={c.type} onChange={e => toggle(c.code, Number(e.target.value) as 1 | -1)} aria-label={`Loại tiêu chí ${c.code}`} className="field text-[14px]">
                    <option value={1}>Lợi ích</option>
                    <option value={-1}>Chi phí</option>
                  </select>
                </td>
                <td className="r">{(meta.paper_weights[c.code] ?? 0).toFixed(4).replace('.', ',')}</td>
                <td className="text-muted text-[12px] leading-snug max-w-[420px]">{c.description}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  )
}
