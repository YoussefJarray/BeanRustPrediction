import { Fragment } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CheckCircle2,
  Info,
  Inbox,
  Loader2,
  TriangleAlert
} from 'lucide-react'
import { Alert as ShadAlert, AlertDescription, AlertTitle } from './components/ui/alert.jsx'
import { Badge } from './components/ui/badge.jsx'
import { Button } from './components/ui/button.jsx'
import { Label } from './components/ui/label.jsx'
import { TableHead } from './components/ui/table.jsx'
import { cn } from './lib/utils.js'
import { useI18n } from './i18n.jsx'

export const TYPE_COLORS = {
  CNN: '#3b82f6',
  Transformer: '#8b5cf6',
  Hybrid: '#f59e0b'
}

export const CLASS_COLORS = ['#c2780b', '#d94b64', '#1f9d6d']

export const shortClass = (name = '') =>
  name.replaceAll('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase())

export function TypeBadge({ type, className }) {
  const value = type || 'Hybrid'
  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1.5 border-border/80 bg-muted/30 px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground',
        className
      )}
    >
      <span
        className="h-1.5 w-1.5 rounded-full"
        style={{ background: TYPE_COLORS[value] ?? TYPE_COLORS.Hybrid }}
        aria-hidden="true"
      />
      {value}
    </Badge>
  )
}

export function Card({ title, subtitle, actions, children, className = '', bodyClassName = '' }) {
  return (
    <section className={cn('overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm', className)}>
      {(title || actions) && (
        <header className="flex flex-col gap-3 border-b px-4 py-3.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:px-5">
          <div className="min-w-0">
            {title && <h2 className="text-[13px] font-semibold tracking-tight">{title}</h2>}
            {subtitle && (
              <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className={cn('p-4 sm:p-5', bodyClassName)}>{children}</div>
    </section>
  )
}

export function Kpi({ label, value, hint, className }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function StatTile({ label, value, hint, accent = false, icon: Icon }) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col justify-between rounded-lg border bg-card px-4 py-3.5 shadow-sm',
        accent && 'border-primary/25 bg-primary/[0.04]'
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </p>
        {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden="true" />}
      </div>
      <p className="mt-1.5 truncate text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function Field({ label, htmlFor, children, hint, className }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <Label htmlFor={htmlFor} className="text-[11px] font-medium text-muted-foreground">
          {label}
        </Label>
      )}
      {children}
      {hint && <p className="text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function SortHeader({ label, sortKey, sort, onSort, numeric, className }) {
  const active = sort?.key === sortKey
  const Icon = !active ? ArrowUpDown : sort.dir === 'asc' ? ArrowUp : ArrowDown
  return (
    <TableHead className={cn(numeric && 'text-right', className)}>
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={cn(
          'inline-flex items-center gap-1 transition-colors hover:text-foreground',
          active && 'text-foreground'
        )}
      >
        {label}
        <Icon className={cn('h-3 w-3', active ? 'opacity-100' : 'opacity-35')} aria-hidden="true" />
      </button>
    </TableHead>
  )
}

export function Loading({ label }) {
  const { t } = useI18n()
  return (
    <div className="flex items-center gap-2.5 py-8 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
      <span>{label || t('Chargement…', 'Loading…')}</span>
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  const { t } = useI18n()
  if (!error) return null
  return (
    <ShadAlert variant="destructive" className="mb-4">
      <TriangleAlert className="h-4 w-4" />
      <AlertTitle>{t('Impossible de charger les données', 'Could not load the data')}</AlertTitle>
      <AlertDescription>
        <p className="font-mono text-xs">{String(error.message || error)}</p>
        <p className="mt-1 text-xs">
          {t(
            'Vérifiez que le serveur Python tourne et que RESULTS_DIR pointe vers le bon dossier.',
            'Check that the Python server is running and that RESULTS_DIR points to the right folder.'
          )}
        </p>
        {onRetry && (
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            {t('Réessayer', 'Retry')}
          </Button>
        )}
      </AlertDescription>
    </ShadAlert>
  )
}

export function EmptyState({ title, children, icon: Icon = Inbox }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center">
      <Icon className="mb-3 h-6 w-6 text-muted-foreground/50" aria-hidden="true" />
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  )
}

export function Segmented({ value, options, onChange, className }) {
  return (
    <div
      className={cn('inline-flex shrink-0 items-center rounded-md border bg-muted/50 p-0.5', className)}
      role="group"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          aria-pressed={value === option.value}
          className={cn(
            'rounded px-2.5 py-1 text-[11px] font-medium transition-colors',
            value === option.value
              ? 'bg-background text-foreground shadow-sm ring-1 ring-black/5 dark:ring-white/10'
              : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

export function ConfusionMatrix({ matrix, classes, mode = 'count' }) {
  const { t } = useI18n()
  if (!matrix || !matrix.length) return <EmptyState title="—" />
  const rowTotals = matrix.map((row) => row.reduce((a, b) => a + b, 0))

  return (
    <div className="overflow-x-auto scrollbar-thin">
      <div
        className="grid min-w-[340px] gap-1"
        style={{ gridTemplateColumns: `minmax(100px, 1.3fr) repeat(${classes.length}, minmax(54px, 1fr))` }}
      >
        <div className="flex items-end px-1 pb-1 text-[9px] uppercase tracking-wide text-muted-foreground">
          {t('vrai ↓ / prédit →', 'true ↓ / predicted →')}
        </div>
        {classes.map((name) => (
          <div
            key={name}
            className="truncate px-1 pb-1 text-center text-[10px] font-medium text-muted-foreground"
            title={shortClass(name)}
          >
            {shortClass(name)}
          </div>
        ))}
        {matrix.map((row, i) => (
          <Fragment key={classes[i]}>
            <div
              className="flex items-center truncate rounded bg-muted/50 px-2 py-1.5 text-[11px] font-medium"
              title={shortClass(classes[i])}
            >
              {shortClass(classes[i])}
            </div>
            {row.map((value, j) => {
              const percent = rowTotals[i] ? (100 * value) / rowTotals[i] : 0
              const strongest = Math.max(...row, 1)
              const alpha = value === 0 ? 0 : 6 + 58 * (value / strongest)
              const tint = i === j ? '#10b981' : '#f43f5e'
              return (
                <div
                  key={j}
                  className={cn(
                    'flex min-h-[42px] items-center justify-center rounded border border-transparent text-[11px] font-semibold tabular-nums',
                    value === 0
                      ? 'text-muted-foreground/50'
                      : i === j
                        ? 'text-emerald-900 dark:text-emerald-100'
                        : 'text-rose-900 dark:text-rose-100'
                  )}
                  style={{
                    background: alpha ? `color-mix(in srgb, ${tint} ${alpha}%, transparent)` : undefined
                  }}
                  title={`${shortClass(classes[i])} → ${shortClass(classes[j])} : ${value} (${percent.toFixed(1)}%)`}
                >
                  {mode === 'pct' ? `${percent.toFixed(1)}%` : value}
                </div>
              )
            })}
          </Fragment>
        ))}
      </div>
    </div>
  )
}

export function ProbBars({ probs, classes, highlight }) {
  return (
    <div className="space-y-1.5">
      {probs.map((value, index) => (
        <div className="flex items-center gap-3" key={classes[index]}>
          <span
            className={cn(
              'w-28 shrink-0 truncate text-[11px] sm:w-32',
              highlight === index ? 'font-medium text-foreground' : 'text-muted-foreground'
            )}
            title={shortClass(classes[index])}
          >
            {shortClass(classes[index])}
          </span>
          <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full transition-[width]"
              style={{
                width: `${Math.max(value * 100, value > 0 ? 1.5 : 0)}%`,
                background: CLASS_COLORS[index % CLASS_COLORS.length],
                opacity: highlight === undefined || highlight === index ? 1 : 0.35
              }}
            />
          </span>
          <span
            className={cn(
              'w-12 shrink-0 text-right text-[11px] tabular-nums',
              highlight === index ? 'font-semibold' : 'text-muted-foreground'
            )}
          >
            {(value * 100).toFixed(1)}%
          </span>
        </div>
      ))}
    </div>
  )
}

// Inline horizontal bar scaled between min and max (e.g. CV accuracy in a table row).
export function MiniBar({ value, min, max, color = '#1f9d6d', className }) {
  const span = max - min
  const pct = span > 0 ? Math.max(4, Math.min(100, ((value - min) / span) * 100)) : 50
  return (
    <span className={cn('mt-1 block h-1 w-full min-w-14 overflow-hidden rounded-full bg-muted', className)}>
      <span className="block h-full rounded-full transition-[width]" style={{ width: `${pct}%`, background: color }} />
    </span>
  )
}

// Rank chip: gold / silver / bronze for the podium, muted afterwards.
export function RankChip({ rank, total }) {
  const styles = {
    1: 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300',
    2: 'border-slate-400/40 bg-slate-400/15 text-slate-600 dark:text-slate-300',
    3: 'border-orange-700/30 bg-orange-700/10 text-orange-800 dark:text-orange-300'
  }
  return (
    <span
      className={cn(
        'inline-flex h-6 min-w-6 items-center justify-center rounded-md border px-1 text-[11px] font-bold tabular-nums',
        styles[rank] ?? 'border-border bg-muted/40 text-muted-foreground'
      )}
      title={total ? `#${rank} / ${total}` : `#${rank}`}
    >
      {rank}
    </span>
  )
}

export function MiniLegend({ items }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
      {items.map((item) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />
          {item.label}
        </span>
      ))}
    </div>
  )
}

const ALERT_TONE = {
  info: { variant: 'info', icon: Info },
  warn: { variant: 'warning', icon: TriangleAlert },
  warning: { variant: 'warning', icon: TriangleAlert },
  good: { variant: 'success', icon: CheckCircle2 },
  success: { variant: 'success', icon: CheckCircle2 },
  danger: { variant: 'destructive', icon: TriangleAlert },
  bad: { variant: 'destructive', icon: TriangleAlert }
}

export function Alert({ tone = 'info', title, children, className }) {
  const config = ALERT_TONE[tone] ?? ALERT_TONE.info
  const Icon = config.icon
  return (
    <ShadAlert variant={config.variant} className={className}>
      <Icon className="h-4 w-4" />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </ShadAlert>
  )
}
