import { NavLink } from 'react-router-dom'
import {
  BookOpen,
  GitCompareArrows,
  ImagePlus,
  LayoutDashboard,
  Leaf,
  ScanSearch,
  TriangleAlert
} from 'lucide-react'
import { cn } from '../../lib/utils.js'

const ICONS = {
  overview: LayoutDashboard,
  model: ScanSearch,
  lab: GitCompareArrows,
  predict: ImagePlus,
  errors: TriangleAlert,
  about: BookOpen
}

function NavItem({ item, onNavigate }) {
  const Icon = ICONS[item.icon] ?? LayoutDashboard
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          'group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors',
          isActive
            ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
            : 'text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground'
        )
      }
    >
      {({ isActive }) => (
        <>
          <Icon
            className={cn(
              'h-4 w-4 shrink-0',
              isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-primary'
            )}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
          {item.badge ? (
            <span className="ml-auto rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
              {item.badge}
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  )
}

export function SidebarContent({ groups, meta, readyCount = 0, onNavigate }) {
  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-3 border-b border-sidebar-border px-5 pr-12">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground shadow-sm">
          <Leaf className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold tracking-tight">Leaf Lab</p>
          <p className="truncate text-[11px] text-muted-foreground">Bean leaf classification</p>
        </div>
      </div>

      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5 scrollbar-thin">
        {groups.map((group) => (
          <div key={group.title}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group.title}
            </p>
            <div className="space-y-0.5">
              {group.items.map((item) => (
                <NavItem key={item.to + item.label} item={item} onNavigate={onNavigate} />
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
                'h-2 w-2 rounded-full',
                readyCount > 0 ? 'bg-emerald-500' : 'bg-amber-500'
              )}
            />
            <span className="font-medium">
              {readyCount > 0 ? 'Live inference' : 'Predictions only'}
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            {readyCount > 0
              ? `${readyCount} model${readyCount > 1 ? 's' : ''} ready for live inference`
              : 'No fold weights imported yet'}
          </p>
          {meta?.results_dir && (
            <p
              className="mt-2 truncate font-mono text-[10px] text-muted-foreground/80"
              title={meta.results_dir}
            >
              {meta.results_dir}
            </p>
          )}
          {meta && (
            <p className="mt-1 text-[10px] text-muted-foreground/80">
              {meta.n_pooled} pooled · {meta.n_test} test · {meta.n_folds} folds
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
