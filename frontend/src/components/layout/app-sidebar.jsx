import { NavLink } from 'react-router-dom'
import {
  BookOpen,
  GitCompareArrows,
  ImagePlus,
  Layers,
  LayoutDashboard,
  Leaf,
  ScanSearch,
  TriangleAlert,
  Trophy
} from 'lucide-react'
import { cn } from '../../lib/utils.js'
import { useI18n } from '../../i18n.jsx'

const ICONS = {
  leaderboard: Trophy,
  model: ScanSearch,
  compare: GitCompareArrows,
  ensemble: Layers,
  predict: ImagePlus,
  errors: TriangleAlert,
  about: BookOpen,
  overview: LayoutDashboard
}

function NavItem({ item, onNavigate }) {
  const { t } = useI18n()
  const Icon = ICONS[item.icon] ?? LayoutDashboard
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      aria-disabled={item.disabled || undefined}
      title={item.disabled ? item.disabledHint : undefined}
      className={({ isActive }) =>
        cn(
          'group relative flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors',
          isActive
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-sidebar-foreground/85 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
          item.disabled && !isActive && 'opacity-55'
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={cn(
              'absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-primary transition-opacity',
              isActive ? 'opacity-100' : 'opacity-0'
            )}
            aria-hidden="true"
          />
          <span
            className={cn(
              'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors',
              isActive
                ? 'bg-primary/15 text-primary'
                : 'bg-muted/60 text-muted-foreground group-hover:text-primary'
            )}
          >
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className={cn('truncate text-[13px]', isActive ? 'font-semibold' : 'font-medium')}>
                {item.label}
              </span>
              {item.badge && (
                <span className="shrink-0 rounded-full bg-primary/12 px-1.5 py-px text-[9px] font-semibold uppercase tracking-wide text-primary">
                  {item.badge}
                </span>
              )}
            </span>
            {item.desc && (
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-muted-foreground">
                {item.desc}
              </span>
            )}
            {item.disabled && item.disabledHint && (
              <span className="mt-0.5 block truncate text-[10px] leading-tight text-amber-600 dark:text-amber-400">
                {item.disabledHint}
              </span>
            )}
          </span>
        </>
      )}
    </NavLink>
  )
}

export function SidebarContent({ groups, meta, readyCount = 0, champion, onNavigate }) {
  const { t } = useI18n()
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5 pr-12">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Leaf className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight">Leaf Lab</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {t('Classification de feuilles de haricot', 'Bean leaf classification')}
          </p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5 scrollbar-thin" aria-label={t('Navigation', 'Navigation')}>
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-2 flex items-baseline gap-2 px-2">
              {group.step && (
                <span className="font-mono text-[10px] font-semibold text-primary/80">{group.step}</span>
              )}
              <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                {group.title}
              </span>
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavItem key={item.to} item={item} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-4">
        <div className="rounded-lg border border-sidebar-border bg-background/60 p-3">
          <div className="flex items-center gap-2 text-xs">
            <span
              className={cn(
                'h-2 w-2 shrink-0 rounded-full',
                readyCount > 0 ? 'bg-emerald-500' : 'bg-amber-500'
              )}
            />
            <span className="font-medium">
              {readyCount > 0
                ? t('Inférence en direct', 'Live inference')
                : t('Prédictions enregistrées', 'Stored predictions')}
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            {readyCount > 0
              ? t(
                  `${readyCount} modèle(s) prêt(s) à tester vos images`,
                  `${readyCount} model(s) ready to test your images`
                )
              : t('Aucun poids importé — les analyses restent disponibles.', 'No weights imported — analysis still works.')}
          </p>
          {champion && (
            <p className="mt-2 truncate text-[11px] text-muted-foreground" title={champion}>
              <span className="font-medium text-foreground">{t('Meilleur CV :', 'Best CV:')}</span> {champion}
            </p>
          )}
          {meta && (
            <p className="mt-1 text-[10px] text-muted-foreground/80">
              {meta.n_models ?? '—'} {t('modèles', 'models')} · {meta.n_augmented ?? meta.n_pooled} {t('images (augm.)', 'images (augm.)')} ·{' '}
              {meta.n_test} test · {meta.n_folds} {t('plis', 'folds')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}