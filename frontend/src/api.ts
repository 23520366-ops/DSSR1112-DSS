// Lớp gọi API backend (FastAPI). Mọi lỗi được đổi thành ApiError có thông điệp tiếng Việt.

export type TFN = [number, number, number]

export interface Supplier { id: number; code: string; name: string; location: string; position: number }
export interface Criterion { id: number; code: string; name: string; group: string; type: 1 | -1; description: string; position: number }
export interface Issue { code: string; message: string; row: number | null; col: number | null }

export interface Meta {
  suppliers: Supplier[]
  criteria: Criterion[]
  groups: string[]
  paper_weights: Record<string, number>
  paper_cc: Record<string, number>
  paper_rank: Record<string, number>
}

export interface EvalParams {
  weights?: Record<string, number>
  active?: string[]
  mode?: 'paper' | 'dynamic'
}

export interface EvalResult {
  suppliers: string[]
  supplier_names: string[]
  criteria: string[]
  criteria_names: string[]
  groups: string[]
  mode: string
  weights: number[]
  types: number[]
  normalized: TFN[][]
  weighted: TFN[][]
  fpis: TFN[]
  fnis: TFN[]
  d_plus_ij: number[][]
  d_minus_ij: number[][]
  d_plus: number[]
  d_minus: number[]
  cc: number[]
  rank: number[]
  order: string[]
  warnings: string[]
  explanation: { winner: number; runner_up: number; gap: number; rel_gap: number; contrib: number[]; top_for: number[]; top_against: number[]; text: string }
  pair_explanations: string[]
  stability: { spread: number; runs: number; win_share: number[] }
  radar: Record<string, number[]>
  paper_match: boolean | null
  is_paper_config: boolean
}

export interface DropRow { criterion: number; code: string; name: string; cc: number[] | null; rank: number[] | null; order: string[] | null; changed: boolean; winner_changed: boolean; skipped: boolean }
export interface DropResult { suppliers: string[]; base_cc: number[]; base_rank: number[]; base_order: string[]; rows: DropRow[] }

export interface WinnerMap {
  suppliers: string[]; xs: number[]; ys: number[]; winner: number[][]; gap: (number | null)[][]; rel_gap: (number | null)[][]
  cc: (number | null)[][][]; label_x: string; label_y: string; base_winner: number; share: number[]; text: string
  axis_x_idx: string[]; axis_y_idx: string[]
}

export interface ReversalRow { criterion: number; code: string; name: string; base_weight: number; winner: number; lower: number | null; lower_winner: number | null; upper: number | null; upper_winner: number | null }

export interface SeekResult {
  alternative: number; criterion: number; type: number; t_max: number; original: TFN; leader: number; base_cc: number[]
  already_first: boolean; feasible: boolean; t: number | null; new_tfn: TFN | null; pct_change_m: number | null; cc_after: number[] | null
  curve?: { t: number[]; cc: number[][] }; text: string; suppliers: string[]
  supplier?: string; code?: string; name?: string
}

export interface Scenario {
  id: number; name: string; created_at: string; mode: string; note: string; order: string[]; cc: number[]; suppliers: string[]
  weights: Record<string, number>; active: string[]; types: Record<string, number>; result?: EvalResult
}

export interface CompareResult {
  rows: { supplier: string; app_cc: number; pyfdm_cc: number; paper_cc: number; app_rank: number; paper_rank: number; dynamic_cc: number; dynamic_rank: number; match_pyfdm: boolean; match_paper: boolean }[]
  max_abs_diff_pyfdm: number
  drops: { code: string; order: string[]; changed: boolean; paper_changed: boolean; match: boolean }[]
  all_match: boolean
}

export class ApiError extends Error {
  issues: Issue[]
  status: number
  constructor(message: string, status: number, issues: Issue[] = []) {
    super(message)
    this.issues = issues
    this.status = status
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`/api${path}`, { headers: { 'Content-Type': 'application/json' }, ...init })
  } catch {
    throw new ApiError('Không kết nối được máy chủ tính toán. Chạy lại app\\run.ps1 rồi tải lại trang.', 0)
  }
  if (!res.ok) {
    let body: { detail?: unknown; issues?: Issue[] } = {}
    try { body = await res.json() } catch { /* bỏ qua */ }
    let msg = `Máy chủ trả lỗi ${res.status}. Tải lại trang; nếu vẫn lỗi, xem cửa sổ chạy app\\run.ps1.`
    if (typeof body.detail === 'string') msg = body.detail
    else if (Array.isArray(body.detail)) msg = 'Dữ liệu gửi lên chưa hợp lệ'
    throw new ApiError(msg, res.status, body.issues ?? [])
  }
  return res.json() as Promise<T>
}

const post = <T,>(path: string, body: unknown) => req<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const api = {
  meta: () => req<Meta>('/meta'),
  ratings: () => req<{ suppliers: string[]; criteria: string[]; matrix: (number | null)[][][] }>('/ratings'),
  validateRatings: (matrix: (number | null)[][][]) => post<{ ok: boolean; issues: Issue[] }>('/ratings/validate', { matrix }),
  saveRatings: (matrix: (number | null)[][][]) => req<{ ok: boolean }>('/ratings', { method: 'PUT', body: JSON.stringify({ matrix }) }),
  resetData: () => post<{ ok: boolean }>('/data/reset', {}),
  importCsv: (text: string) => post<{ ok: boolean; rows: number }>('/import/ratings', { text }),
  addSupplier: (code: string, name: string, location: string) => post<{ ok: boolean }>('/suppliers', { code, name, location }),
  deleteSupplier: (code: string) => req<{ ok: boolean }>(`/suppliers/${encodeURIComponent(code)}`, { method: 'DELETE' }),
  setCriterionType: (code: string, type: 1 | -1) => req<{ ok: boolean }>(`/criteria/${code}`, { method: 'PUT', body: JSON.stringify({ type }) }),
  evaluate: (p: EvalParams) => post<EvalResult>('/evaluate', p),
  dropOne: (p: EvalParams) => post<DropResult>('/sensitivity/drop-one', p),
  winnerMap: (p: EvalParams & { axis_x: string; axis_y: string; steps?: number; lo?: number; hi?: number }) => post<WinnerMap>('/sensitivity/winner-map', p),
  rankReversal: (p: EvalParams) => post<{ suppliers: string[]; rows: ReversalRow[] }>('/sensitivity/rank-reversal', p),
  monteCarlo: (p: EvalParams & { spread: number; runs: number }) => post<{ suppliers: string[]; win_share: number[]; mean_rank: number[] }>('/sensitivity/monte-carlo', p),
  goalSeek: (p: EvalParams & { supplier: string; criterion: string }) => post<SeekResult>('/goal-seek', p),
  goalSeekAll: (p: EvalParams) => post<{ suppliers: string[]; rows: SeekResult[] }>('/goal-seek/all', p),
  compare: () => req<CompareResult>('/compare-paper'),
  scenarios: () => req<Scenario[]>('/scenarios'),
  scenario: (id: number) => req<Scenario>(`/scenarios/${id}`),
  saveScenario: (p: EvalParams & { name: string; note?: string }) => post<Scenario>('/scenarios', p),
  deleteScenario: (id: number) => req<{ ok: boolean }>(`/scenarios/${id}`, { method: 'DELETE' }),
}
