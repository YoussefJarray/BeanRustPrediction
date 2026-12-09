import { Languages, Menu, Monitor, Moon, Sun } from 'lucide-react'
import { Button } from '../ui/button.jsx'
import { Tooltip, TooltipContent, TooltipTrigger } from '../ui/tooltip.jsx'
import { useI18n } from '../../i18n.jsx'
import { useTheme } from '../../theme.jsx'
import { cn } from '../../lib/utils.js'

const THEME_ICON = { auto: Monitor, light: Sun, dark: Moon }
const THEME_LABEL = {
  auto: ['Thème automatique (système)', 'Automatic theme (system)'],
  light: ['Thème clair', 'Light theme'],
  dark: ['Thème sombre', 'Dark theme']
}

export function Topbar({ current, currentGroup, readyCount = 0, onOpenMenu }) {
  const { t, lang, toggle } = useI18n()
  const { theme, cycle } = useTheme()
  const ThemeIcon = THEME_ICON[theme] ?? Monitor

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMenu}
        aria-label={t('Ouvrir le menu', 'Open menu')}
      >
        <Menu className="h-5 w-5" />
      </Button>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm">
          <span className="hidden text-muted-foreground sm:inline">Leaf Lab</span>
          {currentGroup && (
            <>
              <span className="hidden text-muted-foreground/50 sm:inline">/</span>
              <span className="hidden truncate text-muted-foreground md:inline">{currentGroup}</span>
            </>
          )}
          <span className="hidden text-muted-foreground/50 sm:inline">/</span>
          <span className="truncate font-medium">{current}</span>
        </div>
      </div>

      <div
        className={cn(
          'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium md:flex',
          readyCount > 0
            ? 'border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            : 'border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300'
        )}
        title={
          readyCount > 0
            ? t('Inférence en direct disponible', 'Live inference available')
            : t('Aucun poids importé — prédictions et analyses seulement', 'No weights imported — predictions and analysis only')
        }
      >
        <span
          className={cn('h-1.5 w-1.5 rounded-full', readyCount > 0 ? 'bg-emerald-500' : 'bg-amber-500')}
        />
        {readyCount > 0
          ? t('Inférence prête', 'Inference ready')
          : t('Prédictions seules', 'Predictions only')}
      </div>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="sm" onClick={toggle} className="gap-1.5 px-2">
            <Languages className="h-4 w-4" />
            <span className="text-xs font-semibold uppercase">{lang}</span>
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('Français / English', 'Français / English')}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" onClick={cycle} aria-label={t('Changer de thème', 'Change theme')}>
            <ThemeIcon className="h-4 w-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {t(THEME_LABEL[theme][0], THEME_LABEL[theme][1])}
          {' · '}
          {t('cliquer pour changer', 'click to change')}
        </TooltipContent>
      </Tooltip>
    </header>
  )
}
