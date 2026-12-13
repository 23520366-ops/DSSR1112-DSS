import clsx from 'clsx'
import { MotionConfig } from 'framer-motion'
import { BarChart3, Database, FileCheck2, FolderOpen, Grid2x2, Home, Keyboard, Moon, Scale, SlidersHorizontal, Sun, Target, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { useStore } from './store'
import { ErrorBox, Swatch, setSupplierCodes, vn } from './ui'
import Overview from './pages/Overview'
import DataPage from './pages/DataPage'
import WeightsPage from './pages/WeightsPage'
import ResultsPage from './pages/ResultsPage'
import SensitivityPage from './pages/SensitivityPage'
import WinnerMapPage from './pages/WinnerMapPage'
import GoalSeekPage from './pages/GoalSeekPage'
import ComparePage from './pages/ComparePage'
import ScenariosPage from './pages/ScenariosPage'

type PageId = 'overview' | 'data' | 'weights' | 'results' | 'sensitivity' | 'map' | 'goal' | 'compare' | 'scenarios'

export const PAGE_META: Record<PageId, { label: string; icon: LucideIcon }> = {
  overview: { label: 'Tổng quan', icon: Home },
  data: { label: 'Dữ liệu', icon: Database },
  weights: { label: 'Trọng số', icon: SlidersHorizontal },
  results: { label: 'Kết quả', icon: BarChart3 },
  sensitivity: { label: 'Độ nhạy', icon: Scale },
  map: { label: 'Bản đồ vùng thắng', icon: Grid2x2 },
  goal: { label: 'Máy đàm phán', icon: Target },
  compare: { label: 'Đối chiếu bài báo', icon: FileCheck2 },
  scenarios: { label: 'Kịch bản', icon: FolderOpen },
}

const NAV: { phase: string; items: PageId[] }[] = [
  { phase: 'Tìm hiểu', items: ['overview', 'data'] },
  { phase: 'Thiết kế', items: ['weights'] },
  { phase: 'Lựa chọn', items: ['results', 'sensitivity', 'map', 'goal', 'compare', 'scenarios'] },
]
const ORDER: PageId[] = NAV.flatMap(g => g.items)

const PAGES: Record<PageId, ComponentType<{ go: (p: PageId) => void }>> = {
  overview: Overview, data: DataPage, weights: WeightsPage, results: ResultsPage, sensitivity: SensitivityPage,
  map: WinnerMapPage, goal: GoalSeekPage, compare: ComparePage, scenarios: ScenariosPage,
}

function readHash(): PageId {
  const h = window.location.hash.replace('#/', '') as PageId
  return h in PAGES ? h : 'overview'
}

export type { PageId }

export default function App() {
  const { theme, setTheme, metaError, meta, result, loading } = useStore()
  const [page, setPage] = useState<PageId>(readHash)
  const [help, setHelp] = useState(false)
  const mainRef = useRef<HTMLElement>(null)

  if (meta) setSupplierCodes(meta.suppliers.map(s => s.code))

  useEffect(() => {
    const on = () => setPage(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const go = (p: PageId) => { window.location.hash = `#/${p}`; setPage(p); window.scrollTo(0, 0) }

  // phím tắt: 1–9 chuyển trang, T đổi sáng/tối, ? xem danh sách phím
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, select, textarea, [contenteditable]')) return
      if (e.key === 'Escape') { setHelp(false); return }
      if (e.key === '?') { setHelp(h => !h); return }
      if (e.key === 't' || e.key === 'T') { setTheme(theme === 'light' ? 'dark' : 'light'); return }
      const n = Number(e.key)
      if (n >= 1 && n <= ORDER.length) { go(ORDER[n - 1]); mainRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const Page = PAGES[page]
  const w = result ? result.explanation.winner : -1

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-full">
        <aside className="w-[224px] shrink-0 border-r border-line bg-surface-2 flex flex-col sticky top-0 h-screen">
          <div className="px-4 pt-4 pb-3">
            <div className="title-serif text-[16px] leading-tight">Chọn nhà cung cấp pin</div>
            <div className="text-[12px] text-muted mt-0.5">Fuzzy TOPSIS · {meta?.criteria.length ?? 15} tiêu chí</div>
          </div>
          <nav className="flex-1 overflow-y-auto scroll-thin px-2 pb-3" aria-label="Các bước">
            {NAV.map(g => (
              <div key={g.phase} className="mt-3">
                <div className="px-2 mb-1 text-[12px] text-muted">{g.phase}</div>
                {g.items.map(id => {
                  const m = PAGE_META[id]
                  const on = page === id
                  const key = ORDER.indexOf(id) + 1
                  return (
                    <button key={id} onClick={() => go(id)} data-testid={`nav-${id}`} aria-current={on ? 'page' : undefined}
                      className={clsx('group w-full flex items-center gap-2.5 h-9 px-2 rounded-md text-[14px] text-left cursor-pointer transition-colors',
                        on ? 'bg-surface text-accent font-medium border border-line' : 'border border-transparent text-ink hover:bg-surface/70')}>
                      <m.icon size={16} strokeWidth={1.6} className={on ? 'text-accent' : 'text-muted'} />
                      <span className="flex-1">{m.label}</span>
                      <span className="text-[12px] text-muted opacity-0 group-hover:opacity-100">{key}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
          <div className="px-3 py-3 border-t border-line space-y-2 text-[12px]">
            <div className="px-1" aria-live="polite">
              <div className="text-muted">{loading ? 'Đang tính lại…' : 'Đề xuất hiện tại'}</div>
              {result && w >= 0 ? (
                <div className="flex items-center gap-1.5 text-[14px] mt-0.5">
                  <Swatch c={result.order[0]} /> <b className="font-semibold">{result.order[0]}</b>
                  <span className="text-muted num">CC {vn(result.cc[w])}</span>
                </div>
              ) : <div className="text-[14px]">–</div>}
            </div>
            <div className="flex gap-1">
              <button onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} data-testid="theme-toggle"
                className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-md border border-line-strong bg-surface text-[14px] hover:bg-surface-2 cursor-pointer">
                {theme === 'light' ? <Moon size={15} strokeWidth={1.6} /> : <Sun size={15} strokeWidth={1.6} />}
                {theme === 'light' ? 'Nền tối' : 'Nền sáng'}
              </button>
              <button onClick={() => setHelp(true)} aria-label="Phím tắt" title="Phím tắt (?)"
                className="w-9 h-9 grid place-items-center rounded-md border border-line-strong bg-surface hover:bg-surface-2 cursor-pointer">
                <Keyboard size={15} strokeWidth={1.6} />
              </button>
            </div>
          </div>
        </aside>
        <main ref={mainRef} tabIndex={-1} className="flex-1 min-w-0 px-8 py-6 max-w-[1320px] outline-none">
          {metaError
            ? <ErrorBox title="Không kết nối được máy chủ">{metaError}</ErrorBox>
            : <Page go={go} />}
        </main>
      </div>
      {help && <Shortcuts onClose={() => setHelp(false)} />}
    </MotionConfig>
  )
}

function Shortcuts({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-[95] bg-ink/30 grid place-items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Phím tắt" className="panel w-[380px] p-4" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[16px] font-semibold">Phím tắt</h2>
          <button onClick={onClose} aria-label="Đóng" className="w-9 h-9 grid place-items-center rounded-md hover:bg-surface-2 cursor-pointer"><X size={16} /></button>
        </div>
        <table className="data compact">
          <tbody>
            {ORDER.map((id, k) => <tr key={id}><td className="w-14"><kbd>{k + 1}</kbd></td><td>{PAGE_META[id].label}</td></tr>)}
            <tr><td><kbd>T</kbd></td><td>Đổi nền sáng / tối</td></tr>
            <tr><td><kbd>?</kbd></td><td>Mở hoặc đóng bảng này</td></tr>
            <tr><td><kbd>Ctrl</kbd> <kbd>P</kbd></td><td>In màn Kết quả</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
