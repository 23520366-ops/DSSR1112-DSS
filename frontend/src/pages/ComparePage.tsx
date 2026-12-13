import { Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type CompareResult } from '../api'
import { useStore } from '../store'
import { Badge, ErrorBox, Note, OrderLine, PageHeader, Panel, Spinner, Stat, SupTag } from '../ui'

const Tick = ({ ok }: { ok: boolean }) => ok
  ? <span className="inline-flex items-center gap-1 text-ok"><Check size={15} strokeWidth={2} aria-hidden />khớp</span>
  : <span className="inline-flex items-center gap-1 text-bad"><X size={15} strokeWidth={2} aria-hidden />lệch</span>
const f = (x: number, d: number) => x.toFixed(d).replace('.', ',')

export default function ComparePage() {
  const { dataVersion } = useStore()
  const [c, setC] = useState<CompareResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { api.compare().then(setC).catch(e => setErr(e.message)) }, [dataVersion])
  if (err) return <ErrorBox title="Không đối chiếu được">{err}</ErrorBox>
  if (!c) return <Spinner label="Đang chạy pyFDM để đối chiếu…" />
  const sorted = (key: 'app_rank' | 'paper_rank' | 'dynamic_rank') => [...c.rows].sort((a, b) => a[key] - b[key]).map(r => r.supplier)
  const order = (key: 'app_rank' | 'paper_rank' | 'dynamic_rank') => sorted(key).join(' > ')
  const idx = (s: string) => c.rows.findIndex(r => r.supplier === s)
  const nDropMatch = c.drops.filter(d => d.match).length
  const changed = c.drops.filter(d => d.changed).map(d => d.code)

  return (
    <div data-testid="page-compare">
      <PageHeader step="Bước 3 · Lựa chọn · RQ1" title="Đối chiếu với bài báo"
        desc="Kết quả của hệ thống đặt cạnh thư viện pyFDM (thư viện nhóm tác giả bài báo dùng) và Bảng 3 của bài báo. Màn này luôn dùng dữ liệu và trọng số gốc, không phụ thuộc chỉnh sửa ở các màn khác." />

      <div className="panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line mb-5">
        <Stat testid="cmp-all" label="Kết luận" tone={c.all_match ? 'ok' : 'bad'}
          value={<span className="text-[20px]">{c.all_match ? 'Khớp hoàn toàn' : 'Có điểm lệch'}</span>}
          hint="Thứ hạng, CC và kết quả bỏ từng tiêu chí" />
        <Stat label="Lệch lớn nhất so với pyFDM" value={<span className="text-[20px]">{c.max_abs_diff_pyfdm === 0 ? '0 (trùng tuyệt đối)' : c.max_abs_diff_pyfdm.toExponential(1).replace('.', ',')}</span>}
          hint="Ngưỡng chấp nhận 1e-9" />
        <Stat label="Thứ hạng của hệ thống" value={<span className="text-[16px] font-medium"><OrderLine order={sorted('app_rank')} /></span>}
          hint={`Bài báo: ${order('paper_rank')}`} />
      </div>

      <Panel testid="cmp-table" flush className="mb-5" title={`CC của hệ thống trùng pyFDM tới ${c.max_abs_diff_pyfdm < 1e-12 ? '12' : '9'} chữ số thập phân`}
        info="Bài báo làm tròn CC tới 4 chữ số thập phân nên so khớp với sai số 1e-4.">
        <div className="overflow-x-auto scroll-thin">
          <table className="data">
            <thead><tr><th>Hãng</th><th className="r">CC hệ thống</th><th className="r">CC pyFDM</th><th className="r">CC bài báo</th><th className="r">Hạng hệ thống</th><th className="r">Hạng bài báo</th><th>So với pyFDM</th><th>So với bài báo</th></tr></thead>
            <tbody>
              {c.rows.map((r, i) => (
                <tr key={r.supplier}>
                  <td><SupTag code={r.supplier} i={i} /></td>
                  <td className="r font-medium">{f(r.app_cc, 6)}</td>
                  <td className="r">{f(r.pyfdm_cc, 6)}</td>
                  <td className="r">{f(r.paper_cc, 4)}</td>
                  <td className="r">{r.app_rank}</td>
                  <td className="r">{r.paper_rank}</td>
                  <td><Tick ok={r.match_pyfdm} /></td>
                  <td><Tick ok={r.match_paper} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 items-start">
        <Panel testid="cmp-drops" flush title={`Bỏ từng tiêu chí: ${nDropMatch}/${c.drops.length} trường hợp cùng kết luận với bài báo`}
          subtitle={`Bài báo: chỉ đổi hạng khi bỏ C2, C4, C11. Hệ thống: đổi hạng khi bỏ ${changed.join(', ') || 'không tiêu chí nào'}`}>
          <div className="overflow-auto scroll-thin max-h-[420px]">
            <table className="data compact">
              <thead><tr><th>Bỏ</th><th>Thứ hạng của hệ thống</th><th>Đổi hạng</th><th>So với bài báo</th></tr></thead>
              <tbody>
                {c.drops.map(d => (
                  <tr key={d.code}>
                    <td className="font-medium">{d.code}</td>
                    <td className={d.changed ? '' : 'text-muted'}>{d.order.join(' > ')}</td>
                    <td>{d.changed ? <Badge tone="warn">Có</Badge> : <span className="text-muted">Không</span>}</td>
                    <td><Tick ok={d.match} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <div className="space-y-5">
          <Panel testid="cmp-modes" flush title="Đổi cách đặt nghiệm lý tưởng thì A2 và A4 đổi chỗ" info="Cùng dữ liệu, cùng trọng số; chỉ khác cách chọn phương án lý tưởng và phương án kém nhất.">
            <table className="data compact">
              <thead><tr><th className="w-14">Hạng</th><th>Theo bài báo (1; 1; 1)</th><th className="r">CC</th><th>Lấy max/min</th><th className="r">CC</th></tr></thead>
              <tbody>
                {sorted('app_rank').map((s, k) => {
                  const d = sorted('dynamic_rank')[k]
                  return (
                    <tr key={s}>
                      <td className="num text-muted">{k + 1}</td>
                      <td><SupTag code={s} i={idx(s)} /></td>
                      <td className="r">{f(c.rows[idx(s)].app_cc, 4)}</td>
                      <td><SupTag code={d} i={idx(d)} /></td>
                      <td className="r">{f(c.rows[idx(d)].dynamic_cc, 4)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            <p className="px-4 py-2 border-t border-line text-muted">A2 và A4 sát nhau nên đổi chỗ khi đổi điểm tham chiếu; A1 đứng đầu ở cả hai cách.</p>
          </Panel>
          <Note>
            Bài báo không ghi tiêu chí nào là chi phí. Coi <b>C13</b> là chi phí thì cả thứ hạng gốc lẫn ba tiêu chí làm đổi hạng đều trùng bài báo. Đây là giả thuyết kiểm chứng ngược, không phải số liệu công bố.
          </Note>
        </div>
      </div>
    </div>
  )
}
