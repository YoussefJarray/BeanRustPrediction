import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowRight,
  Crown,
  Database,
  GitCompareArrows,
  Image as ImageIcon,
  Layers,
  Search,
  Target,
  Trophy
} from 'lucide-react'
import { assetUrl, get } from '../api.js'
import { bubbleConfig, ChartBox, horizontalBarConfig } from '../charts.jsx'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Button } from '../components/ui/button.jsx'
import { Input } from '../components/ui/input.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.jsx'
import { useI18n } from '../i18n.jsx'
import {
  Alert,
  Card,
  EmptyState,
  ErrorBox,
  Loading,
  MiniBar,
  MiniLegend,
  RankChip,
  Segmented,
  SortHeader,
  StatTile,
  TYPE_COLORS,
  TypeBadge
} from '../ui.jsx'

const truncate = (value, length = 44) =>
  value.length > length ? `${value.slice(0, length - 1)}…` : value

export default function Overview({ meta }) {
  const { t, n } = useI18n()
  const navigate = useNavigate()

  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [type, setType] = useState('All')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState({ key: 'cv_mean', dir: 'desc' })
  const [chartMode, setChartMode] = useState('cv')

  const load = () => {
    setError(null)
    get('/api/models')
      .then(setData)
      .catch(setError)
  }

  useEffect(load, [])

  const models = data?.models ?? []

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return models.filter(
      (model) =>
        (type === 'All' || model.type === type) &&
        (!needle || model.name.toLowerCase().includes(needle))
    )
  }, [models, type, query])

  const sorted = useMemo(() => {
    const direction = sort.dir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      let left = a[sort.key]
      let right = b[sort.key]
      if (sort.key === 'name') {
        left = a.name.toLowerCase()
        right = b.name.toLowerCase()
      }
      if (left === null || left === undefined) left = -Infinity
      if (right === null || right === undefined) right = -Infinity
      if (left < right) return -direction
      if (left > right) return direction
      return a.name.localeCompare(b.name)
    })
  }, [filtered, sort])

  const chartRows = useMemo(() => {
    return filtered
      .filter((model) => (chartMode === 'cv' ? model.cv_mean !== null : model.test_acc !== null))
      .sort((a, b) => (chartMode === 'cv' ? b.cv_mean - a.cv_mean : b.test_acc - a.test_acc))
  }, [filtered, chartMode])

  const chartConfig = useMemo(() => {
    if (!chartRows.length) return null
    return horizontalBarConfig({
      labels: chartRows.map((model) => model.name),
      values: chartRows.map((model) => (chartMode === 'cv' ? model.cv_mean : model.test_acc)),
      errors: chartRows.map((model) =>
        chartMode === 'cv'
          ? model.cv_std
          : [Math.max(model.test_acc - model.test_ci[0], 0), Math.max(model.test_ci[1] - model.test_acc, 0)]
      ),
      colors: chartRows.map((model) => TYPE_COLORS[model.type] ?? '#888'),
      labelFormatter: (label) => truncate(label, 36),
      onClick: (label) => navigate(`/model?name=${encodeURIComponent(label)}`)
    })
  }, [chartRows, chartMode, navigate])

  const scatterConfig = useMemo(() => {
    const points = filtered
      .filter((model) => model.train_min !== null && model.cv_mean !== null)
      .map((model) => ({
        name: model.name,
        x: model.train_min,
        y: model.cv_mean,
        type: model.type,
        color: TYPE_COLORS[model.type] ?? '#888',
        r: model.params_m ? Math.min(6 + Math.sqrt(model.params_m) * 1.25, 24) : 5
      }))
    return points.length
      ? bubbleConfig(points, (label) => navigate(`/model?name=${encodeURIComponent(label)}`), {
          x: t('Temps d’entraînement (min)', 'Training time (min)'),
          y: t('Exactitude CV (%)', 'CV accuracy (%)')
        })
      : null
  }, [filtered, navigate, t])

  const changeSort = (key) => {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'name' || key === 'type' ? 'asc' : 'desc' }
    )
  }

  const bestName = data?.best_cv
  const bestModel = models.find((model) => model.name === bestName)

  // Ranking by CV accuracy over ALL models (the table order depends on filters/sort).
  const ranked = useMemo(
    () => [...models].sort((a, b) => (b.cv_mean ?? -Infinity) - (a.cv_mean ?? -Infinity)),
    [models]
  )
  const rankOf = useMemo(
    () => Object.fromEntries(ranked.map((model, index) => [model.name, index + 1])),
    [ranked]
  )
  const cvRange = useMemo(() => {
    const values = models.map((model) => model.cv_mean).filter((value) => value !== null && value !== undefined)
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : { min: 0, max: 100 }
  }, [models])
  const runnerUp = ranked[1] ?? null
  const gapToRunnerUp =
    bestModel && runnerUp ? bestModel.cv_mean - runnerUp.cv_mean : null
  const nearTieAtTop = gapToRunnerUp !== null && gapToRunnerUp < 0.05

  const openModel = (name) => navigate(`/model?name=${encodeURIComponent(name)}`)
  const compareTopTwo = () => {
    if (!bestModel || !runnerUp) return
    navigate(
      `/compare?a=${encodeURIComponent(bestModel.name)}&b=${encodeURIComponent(runnerUp.name)}`
    )
  }

  return (
    <>
      <PageHeader
        eyebrow={t('01 · Explorer', '01 · Explore')}
        title={t('Classement des modèles', 'Model leaderboard')}
        description={t(
          'Les 20 modèles comparés sur la même validation croisée à 5 plis (10 503 images augmentées, 1 167 uniques) et le même jeu de test (128 images). Le classement suit l\'exactitude CV — cliquez sur un modèle pour voir ses graphiques.',
          'All 20 models on the same 5-fold cross-validation (10,503 augmented images, 1,167 unique) and test set (128 images). Ranking follows CV accuracy — click a model to see its charts.'
        )}
        actions={
          <Button variant="outline" size="sm" onClick={() => navigate('/about')}>
            {t('Lire la méthode', 'Read the method')}
            <ArrowRight className="h-3.5 w-3.5" />
          </Button>
        }
      />

      {bestModel && (
        <section className="relative mb-4 overflow-hidden rounded-xl border border-primary/25 bg-gradient-to-br from-primary/[0.09] via-card to-card p-5 shadow-sm sm:p-6">
          <Trophy
            className="pointer-events-none absolute -right-4 -top-4 h-32 w-32 text-primary/[0.08]"
            aria-hidden="true"
          />
          <div className="relative grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(260px,1fr)] lg:items-center">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-primary">
                <Crown className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Meilleur CV — le champion actuel', 'Best CV — the current champion')}
              </p>
              <h2 className="mt-2 break-words text-xl font-semibold tracking-tight sm:text-2xl">
                {bestModel.name}
              </h2>
              <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                <span className="rounded-full border bg-background/70 px-2.5 py-1 font-medium tabular-nums">
                  CV {n(bestModel.cv_mean, 2)} % ± {n(bestModel.cv_std, 2)}
                </span>
                <span className="rounded-full border bg-background/70 px-2.5 py-1 font-medium tabular-nums">
                  Test {n(bestModel.test_acc, 2)} %
                  {bestModel.test_ci && ` [${n(bestModel.test_ci[0], 1)}–${n(bestModel.test_ci[1], 1)}]`}
                </span>
                <span className="rounded-full border bg-background/70 px-2.5 py-1 font-medium tabular-nums">
                  F1 macro {n(bestModel.cv_macro_f1, 3)}
                </span>
                <TypeBadge type={bestModel.type} />
              </div>
              <p className="mt-3 max-w-xl text-[11px] leading-relaxed text-muted-foreground sm:text-[13px]">
                {nearTieAtTop && runnerUp
                  ? t(
                      `Quasi-égalité en tête : ${runnerUp.name} est à moins de 0,05 pt. Ouvrez le face à face pour voir si l’écart est réel.`,
                      `Near-tie at the top: ${runnerUp.name} is within 0.05 pt. Open the head-to-head to see whether the gap is real.`
                    )
                  : runnerUp
                    ? t(
                        `Devant ${runnerUp.name} de ${n(gapToRunnerUp, 2)} pt en CV.`,
                        `Ahead of ${runnerUp.name} by ${n(gapToRunnerUp, 2)} pt on CV.`
                      )
                    : null}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" onClick={() => openModel(bestModel.name)}>
                  {t('Voir ses graphiques', 'See its charts')}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                {runnerUp && (
                  <Button variant="outline" size="sm" className="bg-background/70" onClick={compareTopTwo}>
                    <GitCompareArrows className="h-3.5 w-3.5" />
                    {t('Face à face avec le 2e', 'Head-to-head vs #2')}
                  </Button>
                )}
              </div>
            </div>

            <ol className="space-y-1.5">
              {ranked.slice(0, 3).map((model, index) => (
                <li key={model.name}>
                  <button
                    type="button"
                    onClick={() => openModel(model.name)}
                    className="flex w-full items-center gap-2.5 rounded-lg border bg-background/70 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-background"
                  >
                    <RankChip rank={index + 1} total={models.length} />
                    <span className="min-w-0 flex-1 truncate text-xs font-medium" title={model.name}>
                      {model.name}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums">{n(model.cv_mean, 2)} %</span>
                  </button>
                </li>
              ))}
              <li className="px-1 pt-0.5 text-[11px] text-muted-foreground">
                {t('Podium CV — cliquez pour inspecter un modèle.', 'CV podium — click to inspect a model.')}
              </li>
            </ol>
          </div>
        </section>
      )}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile
          label={t('Images d\'entraînement (augmentées)', 'Training images (augmented)')}
          value={meta ? n(meta.n_augmented ?? meta.n_pooled, 0) : '—'}
          hint={t('1 167 uniques × 9 augmentations', '1,167 unique × 9 augmentations')}
          icon={Database}
        />
        <StatTile
          label={t('Images de test', 'Test images')}
          value={meta ? n(meta.n_test, 0) : '—'}
          hint={t('jeu de test indépendant', 'held-out test set')}
          icon={ImageIcon}
        />
        <StatTile
          label={t('Plis de validation', 'Validation folds')}
          value={meta ? n(meta.n_folds, 0) : '—'}
          hint={t('validation croisée stratifiée', 'stratified cross-validation')}
          icon={Layers}
        />
        <StatTile
          label={t('Modèles évalués', 'Models evaluated')}
          value={data ? n(models.length, 0) : meta ? n(meta.n_models ?? 0, 0) : '—'}
          hint={
            bestModel
              ? t(
                  `meilleur CV : ${n(bestModel.cv_mean, 2)} %`,
                  `best CV: ${n(bestModel.cv_mean, 2)} %`
                )
              : t('sur l’exactitude CV', 'by CV accuracy')
          }
          icon={Target}
          accent
        />
      </div>

      <ErrorBox error={error} onRetry={load} />

      {data?.warnings?.length > 0 && (
        <Alert tone="warn" title={t('Vérification des chiffres', 'Number check')} className="mb-4">
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {data.warnings.slice(0, 5).map((warning) => (
              <li key={warning} className="text-xs">{warning}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="space-y-4">
        <Card
          title={t('Classement des modèles', 'Model leaderboard')}
          subtitle={t(
            'Cliquez sur une ligne pour ouvrir le détail. Le meilleur CV est surligné.',
            'Click a row to open the details. The best CV model is highlighted.'
          )}
          actions={
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="search"
                  placeholder={t('Rechercher un modèle…', 'Search a model…')}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  aria-label={t('Rechercher', 'Search')}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <Segmented
                value={type}
                onChange={setType}
                options={[
                  { value: 'All', label: t('Tous', 'All') },
                  { value: 'CNN', label: 'CNN' },
                  { value: 'Transformer', label: 'Transformer' },
                  { value: 'Hybrid', label: t('Hybrides', 'Hybrid') }
                ]}
              />
            </div>
          }
          bodyClassName="p-0"
        >
          {!data && !error && <Loading />}
          {data && (
            <>
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="h-9 w-12 text-center">#</TableHead>
                    <SortHeader label={t('Modèle', 'Model')} sortKey="name" sort={sort} onSort={changeSort} />
                    <SortHeader label="Type" sortKey="type" sort={sort} onSort={changeSort} />
                    <SortHeader label={t('Param. (M)', 'Params (M)')} sortKey="params_m" sort={sort} onSort={changeSort} numeric />
                    <SortHeader label={t('Exactitude CV', 'CV accuracy')} sortKey="cv_mean" sort={sort} onSort={changeSort} numeric />
                    <SortHeader label={t('F1 macro CV', 'CV macro-F1')} sortKey="cv_macro_f1" sort={sort} onSort={changeSort} numeric />
                    <SortHeader label={t('Exactitude test', 'Test accuracy')} sortKey="test_acc" sort={sort} onSort={changeSort} numeric />
                    <SortHeader label={t('Temps (min)', 'Time (min)')} sortKey="train_min" sort={sort} onSort={changeSort} numeric />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sorted.map((model) => {
                    const best = model.name === bestName
                    return (
                      <TableRow
                        key={model.name}
                        onClick={() => navigate(`/model?name=${encodeURIComponent(model.name)}`)}
                        className={best ? 'cursor-pointer bg-primary/[0.04] hover:bg-primary/[0.07]' : 'cursor-pointer'}
                      >
                        <TableCell className="py-2.5 text-center">
                          <RankChip rank={rankOf[model.name] ?? '—'} total={models.length} />
                        </TableCell>
                        <TableCell className="max-w-[300px] py-2.5">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-medium" title={model.name}>
                              {model.name}
                            </span>
                            {best && (
                              <Badge
                                variant="outline"
                                className="shrink-0 border-primary/25 bg-primary/10 px-1.5 py-0 text-[10px] font-medium text-primary"
                              >
                                {t('meilleur CV', 'best CV')}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <TypeBadge type={model.type} />
                        </TableCell>
                        <TableCell className="py-2.5 text-right tabular-nums text-muted-foreground">
                          {model.params_m !== null && model.params_m !== undefined ? n(model.params_m, 1) : '—'}
                        </TableCell>
                        <TableCell className="min-w-[110px] py-2.5 text-right font-medium tabular-nums">
                          {n(model.cv_mean, 2)}
                          <span className="ml-1 text-[10px] font-normal text-muted-foreground">
                            ± {n(model.cv_std, 2)}
                          </span>
                          <MiniBar
                            value={model.cv_mean ?? cvRange.min}
                            min={cvRange.min}
                            max={cvRange.max}
                            color={best ? '#059669' : (TYPE_COLORS[model.type] ?? '#888')}
                          />
                        </TableCell>
                        <TableCell className="py-2.5 text-right tabular-nums text-muted-foreground">
                          {n(model.cv_macro_f1, 3)}
                        </TableCell>
                        <TableCell className="py-2.5 text-right tabular-nums">
                          {n(model.test_acc, 2)}
                          {model.test_ci && (
                            <span className="ml-1.5 text-[10px] text-muted-foreground">
                              [{n(model.test_ci[0], 1)}–{n(model.test_ci[1], 1)}]
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="py-2.5 text-right tabular-nums text-muted-foreground">
                          {n(model.train_min, 1)}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              {!sorted.length && (
                <div className="p-5">
                  <EmptyState title={t('Aucun modèle ne correspond.', 'No model matches.')} />
                </div>
              )}
              <div className="flex flex-col gap-1 border-t bg-muted/20 px-4 py-2.5 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
                <span>
                  {t(
                    'L’intervalle entre crochets est l’intervalle de Wilson à 95 % du test.',
                    'Brackets show the 95 % Wilson interval on test.'
                  )}
                </span>
                <span>
                  {sorted.length} / {models.length} {t('modèles', 'models')}
                </span>
              </div>
            </>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card
            title={t('Exactitude par modèle', 'Accuracy per model')}
            subtitle={
              chartMode === 'cv'
                ? t(
                    'Barres = moyenne CV, moustaches = écart-type sur 5 plis.',
                    'Bars = CV mean, whiskers = std over 5 folds.'
                  )
                : t(
                    'Barres = exactitude test, moustaches = IC 95 %.',
                    'Bars = test accuracy, whiskers = 95 % CI.'
                  )
            }
            actions={
              <Segmented
                value={chartMode}
                onChange={setChartMode}
                options={[
                  { value: 'cv', label: 'CV' },
                  { value: 'test', label: 'Test' }
                ]}
              />
            }
          >
            <div className="mb-3">
              <MiniLegend
                items={Object.entries(TYPE_COLORS).map(([label, color]) => ({ label, color }))}
              />
            </div>
            {chartConfig ? (
              <ChartBox config={chartConfig} height={Math.max(300, chartRows.length * 27 + 30)} />
            ) : (
              <EmptyState title={t('Aucune donnée à afficher.', 'Nothing to show.')} />
            )}
          </Card>

          <Card
            title={t('Temps vs exactitude', 'Time vs accuracy')}
            subtitle={t(
              'Taille de la bulle = nombre de paramètres. Cliquez pour ouvrir un modèle.',
              'Bubble size = parameter count. Click to open a model.'
            )}
          >
            {scatterConfig ? (
              <>
                <ChartBox config={scatterConfig} height={360} />
                <p className="mt-2 text-[11px] text-muted-foreground">
                  {t(
                    'Plus de temps d’entraînement ne veut pas toujours dire meilleur modèle.',
                    'More training time does not always mean a better model.'
                  )}
                </p>
              </>
            ) : (
              <EmptyState
                title={t('Aucune donnée de temps disponible.', 'No training-time data available.')}
              />
            )}
          </Card>
        </div>

        {meta && !meta.test_dir_ok && meta.assets?.['failed_guesses.png'] && (
          <Card
            title={t('Figure d’erreurs du notebook', 'Notebook error figure')}
            subtitle={t(
              'TEST_DIR n’est pas configuré : cette image pré-rendue remplace la galerie d’erreurs.',
              'TEST_DIR is not configured: this pre-rendered image replaces the errors gallery.'
            )}
            bodyClassName="p-0"
          >
            <img
              src={assetUrl('failed_guesses.png')}
              alt={t('Exemples d’erreurs', 'Failed guesses')}
              className="w-full"
            />
          </Card>
        )}
      </div>
    </>
  )
}
