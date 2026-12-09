import { useEffect, useMemo, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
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

// Old short URLs keep working: they redirect to the canonical, labelled routes.
function Alias({ to }) {
  const { pathname, search } = useLocation()
  const suffix = pathname.replace(/^\/(leaderboard|overview|results|models|detail|lab|comparison|test|inference|gallery|method)/, '')
  return <Navigate to={`${to}${suffix}${search}`} replace />
}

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

  const testConfigured = Boolean(meta?.test_dir_ok)

  const groups = useMemo(
    () => [
      {
        step: '01',
        title: t('Explorer', 'Explore'),
        items: [
          {
            to: '/',
            end: true,
            icon: 'leaderboard',
            label: t('Classement des modèles', 'Model leaderboard'),
            desc: t('Le podium — exactitude CV vs test', 'The podium — CV vs test accuracy')
          },
          {
            to: '/model',
            icon: 'model',
            label: t('Inspecter un modèle', 'Inspect a model'),
            desc: t('Graphiques, erreurs, par classe', 'Charts, errors, per class')
          }
        ]
      },
      {
        step: '02',
        title: t('Comparer & décider', 'Compare & decide'),
        items: [
          {
            to: '/compare',
            icon: 'compare',
            label: t('Face à face', 'Head-to-head'),
            desc: t('Quel modèle gagne, et de combien ?', 'Which model wins, by how much?'),
            badge: t('Verdict', 'Verdict')
          },
          {
            to: '/ensembles',
            icon: 'ensemble',
            label: t('Construire un ensemble', 'Build an ensemble'),
            desc: t('Combinez plusieurs modèles', 'Combine several models')
          }
        ]
      },
      {
        step: '03',
        title: t('Essayer', 'Try it out'),
        items: [
          {
            to: '/predict',
            icon: 'predict',
            label: t('Tester vos images', 'Test your images'),
            desc: t('Vos photos → probabilités par classe', 'Your photos → per-class probabilities')
          },
          {
            to: '/errors',
            icon: 'errors',
            label: t('Galerie des erreurs', 'Error gallery'),
            desc: t('Les images de test ratées', 'Misclassified test images'),
            disabled: !testConfigured,
            disabledHint: t('Nécessite TEST_DIR dans .env', 'Needs TEST_DIR in .env')
          }
        ]
      },
      {
        step: '04',
        title: t('Comprendre', 'Understand'),
        items: [
          {
            to: '/about',
            icon: 'about',
            label: t('Méthode & limites', 'Method & limits'),
            desc: t('Données, définitions, précautions', 'Data, definitions, caveats')
          }
        ]
      }
    ],
    [t, testConfigured]
  )

  const activeItem = useMemo(() => {
    const flat = groups.flatMap((group) =>
      group.items.map((item) => ({ ...item, groupTitle: group.title }))
    )
    return (
      flat
        .sort((a, b) => b.to.length - a.to.length)
        .find((item) =>
          item.to === '/' ? location.pathname === '/' : location.pathname.startsWith(item.to)
        ) ?? flat[0]
    )
  }, [groups, location.pathname])

  const readyCount = weights?.ready?.length ?? 0
  const champion = meta?.best_cv ?? null

  useEffect(() => {
    document.title = `${activeItem?.label ?? 'Leaf Lab'} · Leaf Lab`
  }, [activeItem])

  return (
    <TooltipProvider delayDuration={250}>
      <div className="min-h-screen bg-background">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-[268px] border-r border-sidebar-border lg:block">
          <SidebarContent
            groups={groups}
            meta={meta}
            readyCount={readyCount}
            champion={champion}
          />
        </aside>

        <div className="flex min-h-screen flex-col bg-muted/25 lg:pl-[268px]">
          <Topbar
            current={activeItem?.label}
            currentGroup={activeItem?.groupTitle}
            readyCount={readyCount}
            onOpenMenu={() => setMenuOpen(true)}
          />

          <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
            <Routes>
              <Route path="/" element={<Overview meta={meta} />} />
              <Route path="/model" element={<ModelDetail />} />
              <Route path="/compare" element={<Lab defaultTab="pair" />} />
              <Route path="/ensembles" element={<Lab defaultTab="ensemble" />} />
              <Route
                path="/predict"
                element={<Predict onWeightsChanged={loadWeights} />}
              />
              <Route path="/errors" element={<ErrorsPage meta={meta} />} />
              <Route path="/about" element={<About meta={meta} />} />

              {/* Backwards-compatible aliases for the old route names */}
              <Route path="/leaderboard" element={<Alias to="/" />} />
              <Route path="/overview" element={<Alias to="/" />} />
              <Route path="/results" element={<Alias to="/" />} />
              <Route path="/models" element={<Alias to="/model" />} />
              <Route path="/detail" element={<Alias to="/model" />} />
              <Route path="/lab" element={<Alias to="/compare" />} />
              <Route path="/comparison" element={<Alias to="/compare" />} />
              <Route path="/test" element={<Alias to="/predict" />} />
              <Route path="/inference" element={<Alias to="/predict" />} />
              <Route path="/gallery" element={<Alias to="/errors" />} />
              <Route path="/method" element={<Alias to="/about" />} />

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
              champion={champion}
              onNavigate={() => setMenuOpen(false)}
            />
          </SheetContent>
        </Sheet>
      </div>
    </TooltipProvider>
  )
}
