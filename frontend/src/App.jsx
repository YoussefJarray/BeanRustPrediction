import { useEffect, useMemo, useState } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { useI18n } from './i18n.jsx'
import { get } from './api.js'
import { SidebarContent } from './components/layout/app-sidebar.jsx'
import { Topbar } from './components/layout/topbar.jsx'
import { Sheet, SheetContent, SheetTitle } from './components/ui/sheet.jsx'
import { TooltipProvider } from './components/ui/tooltip.jsx'
import Overview from './pages/Overview.jsx'
import ModelDetail from './pages/ModelDetail.jsx'
import Lab from './pages/Lab.jsx'
import Predict from './pages/Predict.jsx'
import ErrorsPage from './pages/ErrorsPage.jsx'
import About from './pages/About.jsx'

export default function App() {
  const { t } = useI18n()
  const location = useLocation()
  const [meta, setMeta] = useState(null)
  const [weights, setWeights] = useState(null)
  const [menuOpen, setMenuOpen] = useState(false)

  const loadMeta = () => {
    get('/api/meta')
      .then(setMeta)
      .catch(() => setMeta({ test_dir_ok: false, assets: {} }))
  }

  const loadWeights = () => {
    get('/api/weights-status')
      .then(setWeights)
      .catch(() => setWeights(null))
  }

  useEffect(() => {
    loadMeta()
    loadWeights()
  }, [])

  useEffect(() => {
    setMenuOpen(false)
  }, [location.pathname])

  const groups = useMemo(() => {
    const analyse = [
      { to: '/', end: true, icon: 'overview', label: t('Vue d’ensemble', 'Overview') },
      { to: '/model', icon: 'model', label: t('Détail du modèle', 'Model detail') },
      { to: '/lab', icon: 'lab', label: t('Comparer & ensembles', 'Compare & ensembles') }
    ]
    const tools = [
      { to: '/predict', icon: 'predict', label: t('Tester une image', 'Test an image') }
    ]
    if (meta?.test_dir_ok) {
      tools.push({ to: '/errors', icon: 'errors', label: t('Galerie des erreurs', 'Errors gallery') })
    }
    return [
      { title: t('Analyse', 'Analysis'), items: analyse },
      { title: t('Outils', 'Tools'), items: tools },
      { title: t('Projet', 'Project'), items: [{ to: '/about', icon: 'about', label: t('Méthode', 'About') }] }
    ]
  }, [meta?.test_dir_ok, t])

  const flatLinks = groups.flatMap((group) => group.items)
  const current =
    [...flatLinks]
      .sort((a, b) => b.to.length - a.to.length)
      .find((link) =>
        link.to === '/' ? location.pathname === '/' : location.pathname.startsWith(link.to)
      )?.label ?? t('Vue d’ensemble', 'Overview')

  const readyCount = weights?.ready?.length ?? 0

  useEffect(() => {
    document.title = `${current} · Leaf Lab`
  }, [current])

  return (
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-background">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-sidebar-border lg:block">
          <SidebarContent groups={groups} meta={meta} readyCount={readyCount} />
        </aside>

        <div className="flex min-h-screen flex-col bg-muted/25 lg:pl-64">
          <Topbar current={current} readyCount={readyCount} onOpenMenu={() => setMenuOpen(true)} />

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <Routes>
              <Route path="/" element={<Overview meta={meta} />} />
              <Route path="/model" element={<ModelDetail />} />
              <Route path="/lab" element={<Lab />} />
              <Route
                path="/predict"
                element={<Predict onWeightsChanged={loadWeights} />}
              />
              <Route path="/errors" element={<ErrorsPage meta={meta} />} />
              <Route path="/about" element={<About meta={meta} />} />
              <Route path="*" element={<Overview meta={meta} />} />
            </Routes>
          </main>

          <footer className="border-t px-4 py-4 text-[11px] text-muted-foreground sm:px-6 lg:px-8">
            <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span>
                {t(
                  'Projet local — aucune donnée ne quitte votre machine.',
                  'Local project — no data leaves your machine.'
                )}
              </span>
              <span className="truncate font-mono" title={meta?.results_dir}>
                {meta?.results_dir || 'results/'}
              </span>
            </div>
          </footer>
        </div>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-72 border-sidebar-border bg-sidebar p-0">
            <SheetTitle className="sr-only">{t('Navigation', 'Navigation')}</SheetTitle>
            <SidebarContent
              groups={groups}
              meta={meta}
              readyCount={readyCount}
              onNavigate={() => setMenuOpen(false)}
            />
          </SheetContent>
        </Sheet>
      </div>
    </TooltipProvider>
  )
}
