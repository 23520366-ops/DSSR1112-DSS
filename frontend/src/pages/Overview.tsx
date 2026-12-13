import { ArrowRight } from 'lucide-react'
import type { PageId } from '../App'
import { useStore } from '../store'
import { Button, PageHeader, Panel, Spinner, SupTag, Term, TERMS, supColor, vn, vnPct } from '../ui'

const STEPS: { n: number; t: string; d: string; p: PageId; link: string }[] = [
  { n: 1, t: 'Tìm hiểu', d: 'Đọc bảng điểm mờ của 4 hãng và từ điển 15 tiêu chí; sửa ô nếu có số liệu mới.', p: 'data', link: 'Mở dữ liệu' },
  { n: 2, t: 'Thiết kế', d: 'Đặt trọng số cho từng tiêu chí hoặc cả nhóm; bảng xếp hạng tính lại ngay.', p: 'weights', link: 'Chỉnh trọng số' },
  { n: 3, t: 'Lựa chọn', d: 'Xem thứ hạng, độ nhạy, vùng thắng và mức một hãng cần cải thiện để lên nhất.', p: 'results', link: 'Xem kết quả' },
]

export default function Overview({ go }: { go: (p: PageId) => void }) {
  const { meta, result: r, usePaperWeights } = useStore()
  if (!meta) return <Spinner label="Đang tải dữ liệu…" />
  const groups = meta.groups.map(g => {
    const cs = meta.criteria.filter(c => c.group === g)
    return { g, codes: cs.map(c => c.code), w: cs.reduce((a, c) => a + (meta.paper_weights[c.code] ?? 0), 0) }
  })
  const wTotal = groups.reduce((a, g) => a + g.w, 0) || 1

  return (
    <div data-testid="page-overview">
      <PageHeader step="Bước 1 · Tìm hiểu" title="Chọn nhà cung cấp pin cho trạm đổi pin xe điện"
        desc={<>{meta.suppliers.length} hãng, {meta.criteria.length} tiêu chí bền vững chia {meta.groups.length} nhóm. Mỗi điểm là một <Term tip={TERMS.tfn}>số mờ tam giác</Term>; hãng có <Term tip={TERMS.cc}>hệ số gần CC</Term> cao nhất được đề xuất.</>}
        right={<>
          <Button variant="primary" data-testid="start-paper" onClick={() => { usePaperWeights(); go('results') }}>Tính với trọng số bài báo <ArrowRight size={15} /></Button>
          <Button onClick={() => go('data')}>Mở dữ liệu</Button>
        </>} />

      <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] gap-5">
        <Panel flush testid="overview-ranking"
          title={r ? `${r.order[0]} đứng đầu, hơn ${r.suppliers[r.explanation.runner_up]} ${vnPct(r.explanation.rel_gap)}` : 'Bảng xếp hạng'}
          subtitle="Theo trọng số đang dùng; đổi trọng số ở bước 2 thì bảng này đổi theo">
          {!r ? <Spinner /> : (
            <table className="data">
              <thead><tr><th className="w-14">Hạng</th><th>Hãng</th><th>Địa điểm</th><th className="r">CC</th><th className="w-[30%]"></th></tr></thead>
              <tbody>
                {meta.suppliers.map((s, i) => ({ s, i, rank: r.rank[i], cc: r.cc[i] })).sort((a, b) => a.rank - b.rank).map(({ s, i, rank, cc }) => {
                  const max = Math.max(...r.cc)
                  return (
                    <tr key={s.code}>
                      <td className="num">{rank}</td>
                      <td><SupTag code={s.code} i={i} /> <span className="text-muted ml-1">{s.name}</span></td>
                      <td className="text-muted">{s.location || '–'}</td>
                      <td className="r">{vn(cc)}</td>
                      <td><div className="h-2 rounded-[2px]" style={{ width: `${(cc / max) * 100}%`, background: supColor(i) }} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Panel>

        <Panel flush title="Tiêu chí theo nhóm" subtitle="Trọng số entropy trong Bảng 2 của bài báo">
          <table className="data">
            <thead><tr><th>Nhóm</th><th>Tiêu chí</th><th className="r">Trọng số</th></tr></thead>
            <tbody>
              {groups.map(g => (
                <tr key={g.g}>
                  <td className="font-medium">{g.g}</td>
                  <td className="text-muted">{g.codes.join(', ')}</td>
                  <td className="r">{vnPct(g.w / wTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </div>

      <h2 className="text-[16px] font-semibold mt-8 mb-3">Quy trình ra quyết định theo Simon</h2>
      <ol className="panel divide-y divide-line">
        {STEPS.map(s => (
          <li key={s.n} className="flex items-center gap-4 px-4 py-3">
            <span className="w-7 h-7 rounded-full border border-line-strong grid place-items-center text-[14px] font-semibold num shrink-0">{s.n}</span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold">{s.t}</div>
              <div className="text-muted">{s.d}</div>
            </div>
            <Button variant="ghost" onClick={() => go(s.p)}>{s.link} <ArrowRight size={15} /></Button>
          </li>
        ))}
      </ol>

      <p className="text-[12px] text-muted mt-4 max-w-[760px]">
        Nguồn số liệu: Bảng 1 (ma trận mờ) và Bảng 2 (trọng số) trong Więckowski và cộng sự (2023), JEMSE 2(1), 37–52.
        Bài báo không ghi tiêu chí nào là chi phí; nhóm coi C13 (thời gian giao hàng) là chi phí vì cấu hình này cho đúng thứ hạng đã công bố.
        Phím <kbd>1</kbd>–<kbd>9</kbd> chuyển nhanh giữa các màn hình.
      </p>
    </div>
  )
}
