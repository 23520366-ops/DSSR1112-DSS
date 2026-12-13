import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api, ApiError, type EvalParams, type EvalResult, type Meta } from './api'

export type Theme = 'light' | 'dark'

interface Store {
  meta: Meta | null
  metaError: string | null
  reloadMeta: () => Promise<void>
  weights: Record<string, number>
  setWeights: (w: Record<string, number>) => void
  active: string[]
  setActive: (a: string[]) => void
  mode: 'paper' | 'dynamic'
  setMode: (m: 'paper' | 'dynamic') => void
  params: EvalParams
  result: EvalResult | null
  loading: boolean
  error: string | null
  refresh: () => void
  dataVersion: number
  bumpData: () => void
  theme: Theme
  setTheme: (t: Theme) => void
  usePaperWeights: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [meta, setMeta] = useState<Meta | null>(null)
  const [metaError, setMetaError] = useState<string | null>(null)
  const [weights, setWeights] = useState<Record<string, number>>({})
  const [active, setActive] = useState<string[]>([])
  const [mode, setMode] = useState<'paper' | 'dynamic'>('paper')
  const [result, setResult] = useState<EvalResult | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dataVersion, setDataVersion] = useState(0)
  const [theme, setThemeState] = useState<Theme>(() => (localStorage.getItem('dss-theme') as Theme) || 'light')
  const reqId = useRef(0)

  const setTheme = (t: Theme) => { setThemeState(t); localStorage.setItem('dss-theme', t) }
  useEffect(() => { document.documentElement.dataset.theme = theme }, [theme])

  const reloadMeta = useCallback(async () => {
    try {
      const m = await api.meta()
      setMeta(m)
      setMetaError(null)
      setWeights(prev => {
        // giữ trọng số người dùng đã chỉnh; tiêu chí mới thì lấy trọng số bài báo
        const next: Record<string, number> = {}
        for (const c of m.criteria) next[c.code] = prev[c.code] ?? m.paper_weights[c.code] ?? 0
        return next
      })
      setActive(prev => {
        const codes = m.criteria.map(c => c.code)
        return prev.length ? prev.filter(c => codes.includes(c)) : codes
      })
    } catch (e) {
      setMetaError((e as Error).message)
    }
  }, [])

  useEffect(() => { reloadMeta() }, [reloadMeta])

  const params: EvalParams = useMemo(() => ({ weights, active, mode }), [weights, active, mode])

  const refresh = useCallback(() => setDataVersion(v => v + 1), [])

  // tính lại kết quả mỗi khi trọng số / tiêu chí / dữ liệu đổi (debounce 180 ms khi kéo thanh trượt)
  useEffect(() => {
    if (!meta || !active.length) return
    const id = ++reqId.current
    setLoading(true)
    const t = setTimeout(async () => {
      try {
        const r = await api.evaluate(params)
        if (id === reqId.current) { setResult(r); setError(null) }
      } catch (e) {
        if (id === reqId.current) setError(e instanceof ApiError ? e.message : String(e))
      } finally {
        if (id === reqId.current) setLoading(false)
      }
    }, 180)
    return () => clearTimeout(t)
  }, [params, meta, dataVersion, active.length])

  const usePaperWeights = useCallback(() => {
    if (!meta) return
    setWeights({ ...meta.paper_weights })
    setActive(meta.criteria.map(c => c.code))
    setMode('paper')
  }, [meta])

  const value: Store = {
    meta, metaError, reloadMeta, weights, setWeights, active, setActive, mode, setMode, params,
    result, loading, error, refresh, dataVersion, bumpData: refresh, theme, setTheme, usePaperWeights,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore phải nằm trong StoreProvider')
  return s
}


export const fmt = (x: number | null | undefined, d = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ',')

export const pct = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || Number.isNaN(x) ? '–' : (x * 100).toFixed(d).replace('.', ',') + '%'
