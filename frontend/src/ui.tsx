import clsx from 'clsx'
import { animate } from 'framer-motion'
import { AlertCircle, CircleCheck, Info, Inbox, Loader2, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { TFN } from './api'

/* ---------- màu hãng: cố định theo mã, giống nhau ở mọi biểu đồ ---------- */

let CODES: string[] = []
/** App gọi khi danh sách hãng đổi, để supColor(i) tra được mã của hãng thứ i. */
export function setSupplierCodes(codes: string[]) { CODES = codes }

const FIXED = new Set(['A1', 'A2', 'A3', 'A4'])
/** Màu của một hãng, theo mã (A1…A4 cố định) hoặc theo vị trí trong danh sách hãng. */
export function supColor(x: number | string): string {
  const code = typeof x === 'string' ? x : CODES[x] ?? `A${x + 1}`
  if (FIXED.has(code)) return `var(--sup-${code.toLowerCase()})`
  const n = Number(code.replace(/\D/g, '')) || (typeof x === 'number' ? x : 0)
  return `var(--sup-x${n % 2})`
}

/** Style cho thanh trượt: phần trăm đã kéo. */
export const rangeStyle = (value: number, min: number, max: number) =>
  ({ '--p': `${max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0}%` }) as CSSProperties

/** Số chạy mượt từ giá trị cũ sang giá trị mới (dùng khi kéo trọng số). */
export function AnimatedNumber({ value, format = v => v.toFixed(0), className }: {
  value: number; format?: (v: number) => string; className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(value)
  const fmtRef = useRef(format)
  fmtRef.current = format
  useEffect(() => {
    const node = ref.current
    if (!node) return
    const c = animate(prev.current, value, {
      duration: 0.3, ease: 'easeOut',
      onUpdate: v => { node.textContent = fmtRef.current(v) },
    })
    prev.current = value
    return () => { c.stop(); node.textContent = fmtRef.current(value) }
  }, [value])
  return <span ref={ref} className={clsx('num', className)}>{format(value)}</span>
}

/* ---------- khối ---------- */

export function Panel({ title, subtitle, right, info, children, className, testid, flush }: {
  title?: ReactNode; subtitle?: ReactNode; right?: ReactNode; info?: ReactNode
  children: ReactNode; className?: string; testid?: string; flush?: boolean
}) {
  return (
    <section className={clsx('panel', className)} data-testid={testid}>
      {(title || right) && (
        <header className={clsx('flex items-start justify-between gap-4 px-4 pt-3.5', flush ? 'pb-3 border-b border-line' : 'pb-1')}>
          <div className="min-w-0">
            {title && <h2 className="text-[16px] font-semibold leading-snug flex items-center gap-1.5">{title}{info && <InfoTip>{info}</InfoTip>}</h2>}
            {subtitle && <p className="text-[12px] text-muted mt-0.5">{subtitle}</p>}
          </div>
          {right && <div className="shrink-0">{right}</div>}
        </header>
      )}
      <div className={flush ? '' : 'px-4 pb-4 pt-2'}>{children}</div>
    </section>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
export const buttonClass = (variant: Variant = 'secondary', extra?: string) => clsx(
  'inline-flex items-center justify-center gap-1.5 h-9 rounded-md px-3 text-[14px] font-medium whitespace-nowrap',
  'disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer select-none transition-colors',
  variant === 'primary' && 'bg-accent text-on-accent hover:opacity-90',
  variant === 'secondary' && 'border border-line-strong bg-surface text-ink hover:bg-surface-2',
  variant === 'ghost' && 'text-ink hover:bg-surface-2 px-2',
  variant === 'danger' && 'border border-line-strong bg-surface text-bad hover:bg-bad-bg',
  extra,
)

export function Button({ variant = 'secondary', className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" {...rest} className={buttonClass(variant, className)}>{children}</button>
}

export function PageHeader({ step, title, desc, right }: { step?: string; title: string; desc?: ReactNode; right?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 mb-5 pb-4 border-b border-line">
      <div className="min-w-0">
        {step && <div className="text-[12px] text-muted mb-1">{step}</div>}
        <h1 className="title-serif text-[28px] leading-tight">{title}</h1>
        {desc && <p className="text-[14px] text-muted mt-1 max-w-[720px]">{desc}</p>}
      </div>
      {right && <div className="flex flex-wrap gap-2 no-print">{right}</div>}
    </header>
  )
}

/* ---------- giải thích thuật ngữ ---------- */

function Bubble({ anchor, children, id }: { anchor: HTMLElement; children: ReactNode; id: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const w = 280
    const x = Math.max(8, Math.min(r.left - 8, window.innerWidth - w - 8))
    const below = r.bottom + 6
    const y = below + 110 > window.innerHeight ? Math.max(8, r.top - 6 - 100) : below
    setPos({ x, y })
  }, [anchor])
  if (!pos) return null
  return createPortal(
    <span id={id} role="tooltip"
      className="fixed z-[100] max-w-[280px] rounded-md bg-ink text-bg text-[12px] font-normal leading-snug px-2.5 py-2 pointer-events-none"
      style={{ left: pos.x, top: pos.y }}>
      {children}
    </span>,
    document.body,
  )
}

/** Thuật ngữ có giải thích một câu khi rê chuột hoặc focus bằng bàn phím. */
export function Term({ children, tip }: { children: ReactNode; tip: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const id = useId()
  return (
    <span ref={ref} tabIndex={0} aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      className="underline decoration-dotted decoration-faint underline-offset-[3px] cursor-help">
      {children}
      {open && ref.current && <Bubble anchor={ref.current} id={id}>{tip}</Bubble>}
    </span>
  )
}

export function InfoTip({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const id = useId()
  return (
    <button ref={ref} type="button" aria-label="Giải thích" aria-describedby={open ? id : undefined}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
      className="text-faint hover:text-ink cursor-help inline-grid place-items-center w-5 h-5 no-print">
      <Info size={14} strokeWidth={1.75} />
      {open && ref.current && <Bubble anchor={ref.current} id={id}>{children}</Bubble>}
    </button>
  )
}

export const TERMS = {
  cc: 'Mức độ gần với phương án lý tưởng; càng gần 1 càng tốt.',
  tfn: 'Ba số (thấp nhất; khả dĩ nhất; cao nhất) thay cho một điểm duy nhất.',
  fpis: 'Phương án tưởng tượng đạt điểm tốt nhất ở mọi tiêu chí.',
  fnis: 'Phương án tưởng tượng đạt điểm kém nhất ở mọi tiêu chí.',
  dplus: 'Tổng khoảng cách tới phương án lý tưởng; càng nhỏ càng tốt.',
  dminus: 'Tổng khoảng cách tới phương án kém nhất; càng lớn càng tốt.',
  weight: 'Mức quan trọng của tiêu chí; tổng các trọng số luôn là 100%.',
  ctype: 'Lợi ích là càng cao càng tốt, chi phí là càng thấp càng tốt.',
  benefit: 'Tiêu chí lợi ích: điểm càng cao càng tốt.',
  cost: 'Tiêu chí chi phí: điểm càng thấp càng tốt, ví dụ thời gian giao hàng.',
  stability: 'Tỉ lệ số lần vẫn đứng nhất khi trọng số dao động ngẫu nhiên.',
  goal: 'Đặt trước kết quả muốn có rồi tính ngược giá trị đầu vào cần đạt.',
  whatif: 'Đổi đầu vào rồi xem kết quả thay đổi thế nào.',
}

/* ---------- số liệu, nhãn trạng thái ---------- */

/** Một ô số liệu trong dải số liệu (không phải thẻ riêng). */
export function Stat({ label, value, hint, testid, tone }: {
  label: ReactNode; value: ReactNode; hint?: ReactNode; testid?: string; tone?: 'ok' | 'warn' | 'bad'
}) {
  return (
    <div className="px-4 py-3 min-w-0" data-testid={testid}>
      <div className="text-[12px] text-muted">{label}</div>
      <div className={clsx('text-[28px] font-semibold leading-tight num mt-0.5',
        tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn', tone === 'bad' && 'text-bad')}>{value}</div>
      {hint && <div className="text-[12px] text-muted mt-0.5">{hint}</div>}
    </div>
  )
}

export function Badge({ tone = 'neutral', children, className }: { tone?: 'ok' | 'warn' | 'bad' | 'neutral' | 'accent'; children: ReactNode; className?: string }) {
  return (
    <span className={clsx('inline-flex items-center gap-1 rounded px-1.5 py-px text-[12px] font-medium whitespace-nowrap', className,
      tone === 'ok' && 'bg-ok-bg text-ok', tone === 'warn' && 'bg-warn-bg text-warn', tone === 'bad' && 'bg-bad-bg text-bad',
      tone === 'neutral' && 'bg-surface-2 text-muted', tone === 'accent' && 'bg-accent-soft text-accent')}>
      {children}
    </span>
  )
}

export function Spinner({ label = 'Đang tính…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 text-muted text-[14px] py-10 justify-center" role="status">
      <Loader2 size={16} className="animate-spin motion-reduce:animate-none" /> {label}
    </div>
  )
}

/** Hộp lỗi: nói lỗi ở đâu và cách sửa. */
export function ErrorBox({ title, children, action }: { title?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 items-start rounded-md border border-bad/30 border-l-[3px] border-l-bad bg-bad-bg px-3 py-2.5 text-[14px] text-ink">
      <AlertCircle size={16} className="mt-0.5 shrink-0 text-bad" />
      <div className="min-w-0">
        {title && <div className="font-semibold text-bad">{title}</div>}
        <div>{children}</div>
        {action && <div className="mt-1.5">{action}</div>}
      </div>
    </div>
  )
}

export function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'ok' }) {
  const Icon = tone === 'warn' ? TriangleAlert : tone === 'ok' ? CircleCheck : Info
  return (
    <div className={clsx('flex gap-2.5 items-start rounded-md border-l-[3px] px-3 py-2.5 text-[14px]',
      tone === 'neutral' && 'border-l-line-strong bg-surface-2', tone === 'warn' && 'border-l-warn bg-warn-bg', tone === 'ok' && 'border-l-ok bg-ok-bg')}>
      <Icon size={16} strokeWidth={1.75} className={clsx('mt-0.5 shrink-0', tone === 'warn' ? 'text-warn' : tone === 'ok' ? 'text-ok' : 'text-muted')} />
      <div>{children}</div>
    </div>
  )
}

/** Trạng thái rỗng: nói vì sao trống và làm gì tiếp. */
export function Empty({ title, children, action, icon: Icon = Inbox }: { title: string; children?: ReactNode; action?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="text-center py-10 px-4">
      <Icon size={28} strokeWidth={1.25} className="mx-auto mb-2 text-faint" />
      <div className="text-[14px] font-medium">{title}</div>
      {children && <div className="text-[14px] text-muted mt-0.5 max-w-[360px] mx-auto">{children}</div>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

/** Thông báo ở góc dưới, tự đóng sau 6 giây, có thể kèm Hoàn tác. */
export function Toast({ msg, onClose, action }: { msg: ReactNode | null; onClose: () => void; action?: { label: string; run: () => void } }) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => closeRef.current(), 6000)
    return () => clearTimeout(t)
  }, [msg])
  if (!msg) return null
  return createPortal(
    <div role="status" data-testid="toast"
      className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-3 rounded-md bg-ink text-bg pl-4 pr-2 py-2 text-[14px] max-w-[520px]">
      <span>{msg}</span>
      {action && <button className="font-semibold underline underline-offset-2 cursor-pointer h-9 px-2" onClick={() => { action.run(); onClose() }}>{action.label}</button>}
      <button aria-label="Đóng" onClick={onClose} className="opacity-70 hover:opacity-100 cursor-pointer w-9 h-9 grid place-items-center"><X size={15} /></button>
    </div>,
    document.body,
  )
}

/** Tam giác nhỏ minh họa số mờ (l, m, u) trên thang [0, 1]. */
export function MiniTri({ v, w = 46, h = 16, color = 'var(--muted)' }: { v: TFN; w?: number; h?: number; color?: string }) {
  const [l, m, u] = v.map(x => Math.max(0, Math.min(1, Number.isFinite(x) ? x : 0)))
  const X = (x: number) => 1 + x * (w - 2)
  return (
    <svg width={w} height={h} aria-hidden className="block overflow-visible shrink-0">
      <line x1={1} y1={h - 1} x2={w - 1} y2={h - 1} stroke="var(--line-strong)" />
      <polygon points={`${X(l)},${h - 1} ${X(m)},1 ${X(u)},${h - 1}`} fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.2} />
    </svg>
  )
}

export function Segmented<T extends string>({ value, options, onChange, testid, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; testid?: string; label?: string
}) {
  return (
    <div className="inline-flex rounded-md border border-line-strong bg-surface" role="radiogroup" aria-label={label} data-testid={testid}>
      {options.map(o => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={clsx('h-9 px-3 rounded text-[14px] cursor-pointer transition-colors',
            value === o.value ? 'bg-accent-soft text-accent font-medium' : 'text-muted hover:text-ink')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Ô vuông màu của hãng. */
export function Swatch({ c, size = 10 }: { c: number | string; size?: number }) {
  return <span aria-hidden className="inline-block rounded-[2px] shrink-0" style={{ width: size, height: size, background: supColor(c) }} />
}

/** Mã hãng kèm ô màu, dùng trong bảng và câu chữ. */
export function SupTag({ code, i, strong = true }: { code: string; i?: number; strong?: boolean }) {
  return (
    <span className={clsx('inline-flex items-center gap-1.5 whitespace-nowrap', strong && 'font-semibold')}>
      <Swatch c={i ?? code} /> {code}
    </span>
  )
}

/** Thứ hạng dạng "A1 > A4 > A2 > A3" có ô màu. */
export function OrderLine({ order }: { order: string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
      {order.map((s, k) => <span key={s} className="inline-flex items-center gap-1.5">{k > 0 && <span className="text-faint">›</span>}<SupTag code={s} /></span>)}
    </span>
  )
}

/** Định dạng số kiểu Việt Nam. */
export const vn = (x: number | null | undefined, d = 4) =>
  x === null || x === undefined || Number.isNaN(x) ? '–' : x.toFixed(d).replace('.', ',')
export const vnPct = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined || Number.isNaN(x) ? '–' : `${(x * 100).toFixed(d).replace('.', ',')}%`

/** Cấu hình chung cho Recharts: tắt animation, lưới nhạt. */
export const CHART = {
  grid: { stroke: 'var(--line)', vertical: false },
  axisTick: { fill: 'var(--muted)', fontSize: 12 },
  tooltip: { background: 'var(--surface)', border: '1px solid var(--line-strong)', color: 'var(--ink)', fontSize: 12, borderRadius: 6, boxShadow: 'none' },
}
