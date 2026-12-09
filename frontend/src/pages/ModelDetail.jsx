import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ChevronDown, GitCompareArrows, Trophy } from 'lucide-react'
import { assetUrl, get } from '../api.js'
import {
  barWithMeanConfig,
  ChartBox,
  groupedBarConfig,
  horizontalBarConfig,
  stackedBarConfig,
  xyLineConfig
} from '../charts.jsx'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Button } from '../components/ui/button.jsx'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../components/ui/select.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.jsx'
import { useI18n } from '../i18n.jsx'
import {
  Card,
  CLASS_COLORS,
  ConfusionMatrix,
  EmptyState,
  ErrorBox,
  Loading,
  MiniBar,
  RankChip,
  Segmented,
  shortClass,
  TypeBadge,
  TYPE_COLORS
} from '../ui.jsx'

const METRIC_COLORS = { Precision: '#3b82f6', Recall: '#f59e0b', F1: '#10b981' }

function ClassTable({ rows, title }) {
  const { t, n } = useI18n()
  if (!rows?.length) return <EmptyState title={t('Pas de données.', 'No data.')} />
  return (
    <Table className="min-w-[360px]">
      <TableHeader>
        <TableRow className="bg-muted/30 hover:bg-muted/30">
          <TableHead className="h-8">{title}</TableHead>
          <TableHead className="h-8 text-right">Precision</TableHead>
          <TableHead className="h-8 text-right">Recall</TableHead>
          <TableHead className="h-8 min-w-[110px] text-right">F1</TableHead>
          <TableHead className="h-8 text-right">{t('Images', 'Images')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row, index) => {
          const macro = row.class === 'macro'
          return (
            <TableRow key={row.class} className={macro ? 'bg-muted/20 font-medium' : ''}>
              <TableCell className="py-2">
                {macro ? t('Macro', 'Macro') : row.class.replaceAll('_', ' ')}
              </TableCell>
              <TableCell className="py-2 text-right tabular-nums">{n(row.precision, 3)}</TableCell>
              <TableCell className="py-2 text-right tabular-nums">{n(row.recall, 3)}</TableCell>
              <TableCell className="py-2 text-right tabular-nums">
                {n(row.f1, 3)}
                {!macro && (
                  <MiniBar
                    value={(row.f1 ?? 0) * 100}
                    min={0}
                    max={100}
                    color={CLASS_COLORS[index % CLASS_COLORS.length]}
                  />
                )}
              </TableCell>
              <TableCell className="py-2 text-right tabular-nums text-muted-foreground">{row.support}</TableCell>
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}

function Metric({ label, value, hint }) {
  return (
    <div className="bg-card p-4">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

function Insight({ label, value, hint }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3.5 py-3">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-semibold leading-snug">{value}</p>
      {hint && <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  )
}

const SECTION_LINKS = [
  { id: 'apercu', fr: 'Aperçu', en: 'Overview' },
  { id: 'par-classe', fr: 'Par classe', en: 'Per class' },
  { id: 'erreurs', fr: 'Erreurs', en: 'Errors' },
  { id: 'fiabilite', fr: 'Fiabilité (ROC, calibration)', en: 'Reliability (ROC, calibration)' },
  { id: 'classement', fr: 'Dans le classement', en: 'In the ranking' }
]

export default function ModelDetail() {
  const { t, n } = useI18n()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const name = params.get('name')

  const [catalogue, setCatalogue] = useState([])
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState(null)
  const [cmMode, setCmMode] = useState('count')
  const [classSplit, setClassSplit] = useState('cv')
  const [confSplit, setConfSplit] = useState('cv')
  const [rocSplit, setRocSplit] = useState('cv')

  useEffect(() => {
    get('/api/models')
      .then((data) => setCatalogue(data.models))
      .catch(() => setCatalogue([]))
  }, [])

  useEffect(() => {
    if (!name && catalogue.length) {
      const best = catalogue.reduce((a, b) => (b.cv_mean > a.cv_mean ? b : a))
      setParams({ name: best.name }, { replace: true })
    }
  }, [name, catalogue, setParams])

  useEffect(() => {
    if (!name) return
    setDetail(null)
    setError(null)
    get(`/api/model?name=${encodeURIComponent(name)}`)
      .then(setDetail)
      .catch(setError)
  }, [name])

  // -- Ranking context (this model among all the others) -------------------
  const ranking = useMemo(
    () => [...catalogue].sort((a, b) => (b.cv_mean ?? -Infinity) - (a.cv_mean ?? -Infinity)),
    [catalogue]
  )
  const rank = name ? ranking.findIndex((model) => model.name === name) + 1 : 0
  const bestEntry = ranking[0] ?? null
  const gapToBest =
    rank > 0 && bestEntry && name ? bestEntry.cv_mean - (ranking[rank - 1]?.cv_mean ?? 0) : null

  // -- Chart configs --------------------------------------------------------
  const foldConfig = useMemo(() => {
    if (!detail?.cv?.per_fold?.length) return null
    return barWithMeanConfig({
      labels: detail.cv.per_fold.map((_, index) => t(`Pli ${index + 1}`, `Fold ${index + 1}`)),
      values: detail.cv.per_fold,
      color: '#1f9d6d',
      mean: detail.cv.mean,
      meanLabel: t('Moyenne CV', 'CV mean'),
      yTitle: t('Exactitude (%)', 'Accuracy (%)')
    })
  }, [detail, t])

  const cvVsTestConfig = useMemo(() => {
    if (!detail) return null
    return horizontalBarConfig({
      labels: [t('Validation croisée (CV)', 'Cross-validation (CV)'), t('Jeu de test', 'Test set')],
      values: [detail.cv.mean, detail.test.acc],
      errors: [
        detail.cv.std,
        [Math.max(detail.test.acc - detail.test.ci_low, 0), Math.max(detail.test.ci_high - detail.test.acc, 0)]
      ],
      colors: ['#059669', '#3b82f6'],
      labelFormatter: (label) => label
    })
  }, [detail, t])

  const confidence = confSplit === 'test' ? detail?.confidence_test : detail?.confidence
  const confidenceConfig = useMemo(() => {
    if (!confidence?.bins?.length) return null
    return groupedBarConfig({
      labels: confidence.bins.map((_, index) => `${index * 10}–${index * 10 + 10}%`),
      datasets: [
        { label: t('Correctes', 'Correct'), data: confidence.correct, backgroundColor: '#1f9d6d' },
        { label: t('Erreurs', 'Wrong'), data: confidence.wrong, backgroundColor: '#e11d48' }
      ],
      yTitle: t('Nombre d’images', 'Number of images'),
      percentage: false
    })
  }, [confidence, t])

  const classRows = classSplit === 'test' ? detail?.test?.per_class : detail?.cv?.per_class
  const perClassConfig = useMemo(() => {
    const rows = (classRows ?? []).filter((row) => row.class !== 'macro')
    if (!rows.length) return null
    return groupedBarConfig({
      labels: rows.map((row) => shortClass(row.class)),
      datasets: [
        { label: 'Precision', data: rows.map((row) => (row.precision ?? 0) * 100), backgroundColor: METRIC_COLORS.Precision },
        { label: 'Recall', data: rows.map((row) => (row.recall ?? 0) * 100), backgroundColor: METRIC_COLORS.Recall },
        { label: 'F1', data: rows.map((row) => (row.f1 ?? 0) * 100), backgroundColor: METRIC_COLORS.F1 }
      ],
      yTitle: '%',
      percentage: true
    })
  }, [classRows])

  const rocData = rocSplit === 'test' ? detail?.roc?.test : detail?.roc?.cv
  const rocConfig = useMemo(() => {
    if (!rocData?.per_class?.length) return null
    const datasets = rocData.per_class.map((curve, index) => ({
      label: `${shortClass(curve.class)} · AUC ${curve.auc?.toFixed(3) ?? '—'}`,
      data: curve.fpr.map((fpr, i) => ({ x: fpr, y: curve.tpr[i] })),
      borderColor: CLASS_COLORS[index % CLASS_COLORS.length],
      backgroundColor: CLASS_COLORS[index % CLASS_COLORS.length],
      borderWidth: 2,
      pointRadius: 0,
      pointHoverRadius: 3,
      tension: 0.15
    }))
    datasets.push({
      label: t('Hasard (AUC 0,500)', 'Chance (AUC 0.500)'),
      data: [
        { x: 0, y: 0 },
        { x: 1, y: 1 }
      ],
      borderColor: '#a1a1aa',
      borderDash: [5, 5],
      borderWidth: 1.25,
      pointRadius: 0,
      pointHoverRadius: 0
    })
    return xyLineConfig({
      datasets,
      xTitle: t('Faux positifs', 'False positive rate'),
      yTitle: t('Vrais positifs', 'True positive rate')
    })
  }, [rocData, t])

  const calibrationConfig = useMemo(() => {
    const points = detail?.calibration?.points
    if (!points?.length) return null
    return xyLineConfig({
      datasets: [
        {
          label: t('Modèle (taille ∝ images par classe)', 'Model (size ∝ images per class)'),
          data: points.map((point) => ({ x: point.mean_confidence, y: point.accuracy })),
          borderColor: '#059669',
          backgroundColor: '#059669',
          borderWidth: 2,
          pointRadius: 4,
          pointHoverRadius: 6,
          tension: 0.15
        },
        {
          label: t('Parfaitement calibré', 'Perfectly calibrated'),
          data: [
            { x: 0, y: 0 },
            { x: 1, y: 1 }
          ],
          borderColor: '#a1a1aa',
          borderDash: [5, 5],
          borderWidth: 1.25,
          pointRadius: 0,
          pointHoverRadius: 0
        }
      ],
      xTitle: t('Confiance annoncée', 'Stated confidence'),
      yTitle: t('Exactitude réelle', 'Realised accuracy')
    })
  }, [detail, t])

  const contextConfig = useMemo(() => {
    if (!ranking.length) return null
    return horizontalBarConfig({
      labels: ranking.map((model) => model.name),
      values: ranking.map((model) => model.cv_mean),
      errors: ranking.map((model) => model.cv_std),
      colors: ranking.map((model) =>
        model.name === name ? '#059669' : `${TYPE_COLORS[model.type] ?? '#888888'}99`
      ),
      labelFormatter: (label) => (label.length > 34 ? `${label.slice(0, 33)}…` : label),
      onClick: (label) => setParams({ name: label })
    })
  }, [ranking, name, setParams])

  const attentionConfig = useMemo(() => {
    const attention = detail?.attention
    if (!attention?.per_fold?.length) return null
    const labels = [
      ...attention.per_fold.map((_, index) => t(`Pli ${index + 1}`, `Fold ${index + 1}`)),
      t('Global', 'Overall')
    ]
    return stackedBarConfig({
      labels,
      datasets: [
        {
          label: 'VGG16-BN',
          data: [...attention.per_fold.map((fold) => fold[0]), attention.overall[0]],
          backgroundColor: TYPE_COLORS.CNN
        },
        {
          label: 'ViT-B/16',
          data: [...attention.per_fold.map((fold) => fold[1]), attention.overall[1]],
          backgroundColor: TYPE_COLORS.Transformer
        }
      ]
    })
  }, [detail, t])

  const classes = detail?.classes ?? []

  // -- Plain-language takeaways --------------------------------------------
  const insights = useMemo(() => {
    if (!detail) return []
    const rows = []
    if (rank > 0 && ranking.length) {
      rows.push({
        label: t('Dans le classement', 'In the ranking'),
        value: `#${rank} / ${ranking.length} en CV`,
        hint:
          gapToBest !== null && rank > 1
            ? t(`À ${n(gapToBest, 2)} pt du meilleur`, `${n(gapToBest, 2)} pt behind the best`)
            : rank === 1
              ? t('Meilleur CV de tous les modèles', 'Best CV of all models')
              : ''
      })
    }
    const scored = (detail.test?.per_class ?? []).filter((row) => row.class !== 'macro')
    if (scored.length) {
      const best = scored.reduce((a, b) => (b.f1 > a.f1 ? b : a))
      const worst = scored.reduce((a, b) => (b.f1 < a.f1 ? b : a))
      rows.push({
        label: t('Classe la mieux reconnue (test)', 'Best-recognised class (test)'),
        value: `${shortClass(best.class)} · F1 ${n(best.f1, 3)}`,
        hint: t(
          `La plus fragile : ${shortClass(worst.class)} (F1 ${n(worst.f1, 3)})`,
          `Weakest: ${shortClass(worst.class)} (F1 ${n(worst.f1, 3)})`
        )
      })
    }
    const folds = detail.cv?.per_fold ?? []
    if (folds.length) {
      rows.push({
        label: t('Stabilité entre plis', 'Fold stability'),
        value: `${n(Math.max(...folds), 2)} % – ${n(Math.min(...folds), 2)} %`,
        hint: t(
          `Écart max-min de ${n(Math.max(...folds) - Math.min(...folds), 2)} pt sur 5 plis`,
          `Max–min spread of ${n(Math.max(...folds) - Math.min(...folds), 2)} pt over 5 folds`
        )
      })
    }
    return rows
  }, [detail, rank, ranking.length, gapToBest, t, n])

  const scrollTo = (id) =>
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  const compareTarget =
    detail && bestEntry && detail.name !== bestEntry.name ? bestEntry.name : ranking[1]?.name

  return (
    <>
      <PageHeader
        eyebrow={t('01 · Explorer', '01 · Explore')}
        title={detail ? detail.name : t('Inspecter un modèle', 'Inspect a model')}
        description={t(
          'Tous les graphiques d’un modèle : exactitude par pli, CV vs test, scores par classe, erreurs de confusion, courbes ROC et calibration. Données : 10 503 images augmentées (1 167 uniques), 5 plis, 128 images de test.',
          'Every chart for one model: per-fold accuracy, CV vs test, per-class scores, confusion errors, ROC and calibration curves. Data: 10,503 augmented images (1,167 unique), 5 folds, 128 test images.'
        )}
        actions={
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            {detail && compareTarget && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  navigate(
                    `/compare?a=${encodeURIComponent(detail.name)}&b=${encodeURIComponent(compareTarget)}`
                  )
                }
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                {t('Face à face', 'Head-to-head')}
              </Button>
            )}
            <Select value={name || ''} onValueChange={(value) => setParams({ name: value })}>
              <SelectTrigger className="h-9 w-full overflow-hidden text-xs [&>span]:truncate sm:w-[340px]">
                <SelectValue placeholder={t('Choisir un modèle…', 'Choose a model…')} />
              </SelectTrigger>
              <SelectContent className="max-h-[340px] w-[min(92vw,440px)]">
                {catalogue.map((model) => (
                  <SelectItem key={model.name} value={model.name} className="text-xs">
                    {model.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        }
      />

      <ErrorBox error={error} />
      {!detail && !error && <Loading />}

      {detail && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5" role="navigation" aria-label={t('Sections', 'Sections')}>
            {SECTION_LINKS.map((section) => (
              <button
                key={section.id}
                type="button"
                onClick={() => scrollTo(section.id)}
                className="rounded-full border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground shadow-sm transition-colors hover:border-primary/40 hover:text-foreground"
              >
                {t(section.fr, section.en)}
              </button>
            ))}
          </div>

          <Card bodyClassName="p-0">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {rank > 0 && <RankChip rank={rank} total={ranking.length} />}
                  {rank === 1 && (
                    <Badge className="gap-1 border-amber-500/30 bg-amber-500/15 font-medium text-amber-700 dark:text-amber-300">
                      <Trophy className="h-3 w-3" aria-hidden="true" />
                      {t('Meilleur CV', 'Best CV')}
                    </Badge>
                  )}
                  <TypeBadge type={detail.type} />
                </div>
                <h2 className="mt-2 break-words text-lg font-semibold tracking-tight">{detail.name}</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('Validation croisée à 5 plis · graine 42', '5-fold cross-validation · seed 42')}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-normal text-muted-foreground">
                  {t('Temps', 'Time')} {detail.train_min ? `${n(detail.train_min, 1)} min` : '—'}
                </Badge>
                {detail.params_m && (
                  <Badge variant="outline" className="font-normal text-muted-foreground">
                    {n(detail.params_m, 1)} M {t('param.', 'params')}
                  </Badge>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-px border-t bg-border md:grid-cols-4">
              <Metric
                label={t('Exactitude CV', 'CV accuracy')}
                value={`${n(detail.cv.mean, 2)} %`}
                hint={`± ${n(detail.cv.std, 2)} ${t('sur 5 plis', 'over 5 folds')}`}
              />
              <Metric
                label={t('Exactitude test', 'Test accuracy')}
                value={`${n(detail.test.acc, 2)} %`}
                hint={`IC 95 % [${n(detail.test.ci_low, 1)}–${n(detail.test.ci_high, 1)}] · ${detail.test.correct}/${detail.test.n}`}
              />
              <Metric
                label={t('F1 macro CV / test', 'CV / test macro-F1')}
                value={`${n(detail.cv.macro_f1, 3)} / ${n(detail.test.macro_f1, 3)}`}
                hint={t('moyenne des 3 classes', 'average of the 3 classes')}
              />
              <Metric
                label={t('ROC-AUC macro (CV)', 'Macro ROC-AUC (CV)')}
                value={detail.roc?.cv?.macro_auc ? n(detail.roc.cv.macro_auc, 3) : '—'}
                hint={t('1,0 = séparation parfaite', '1.0 = perfect separation')}
              />
            </div>

            {insights.length > 0 && (
              <div className="grid gap-2.5 border-t bg-muted/10 p-4 sm:grid-cols-3 sm:p-5">
                {insights.map((insight) => (
                  <Insight key={insight.label} {...insight} />
                ))}
              </div>
            )}
          </Card>

          {/* ---- Aperçu : plis, CV vs test, confiance ---------------------- */}
          <div id="apercu" className="scroll-mt-20 space-y-4">
            <div className="grid gap-4 xl:grid-cols-2">
              <Card
                title={t('Exactitude par pli', 'Accuracy per fold')}
                subtitle={t(
                  `Barres = chaque pli, ligne rouge = moyenne CV (${n(detail.cv.mean, 2)} %). L’axe est zoomé : lisez les valeurs, pas seulement les hauteurs.`,
                  `Bars = each fold, red line = CV mean (${n(detail.cv.mean, 2)} %). Axis is zoomed: read the values, not just bar heights.`
                )}
              >
                {foldConfig ? (
                  <ChartBox config={foldConfig} height={258} />
                ) : (
                  <EmptyState title={t('Plis non disponibles.', 'Folds not available.')} />
                )}
              </Card>

              <Card
                title={t('CV vs test, avec incertitude', 'CV vs test, with uncertainty')}
                subtitle={t(
                  'CV = moyenne sur 5 plis (± écart-type). Test = 128 images, moustaches = intervalle de Wilson à 95 % — large, car le test est petit.',
                  'CV = mean over 5 folds (± std). Test = 128 images, whiskers = 95 % Wilson interval — wide, because the test set is small.'
                )}
              >
                {cvVsTestConfig ? (
                  <ChartBox config={cvVsTestConfig} height={258} />
                ) : (
                  <EmptyState title={t('Pas de scores.', 'No scores.')} />
                )}
              </Card>
            </div>

            <Card
              title={t('Confiance du modèle', 'Model confidence')}
              subtitle={t(
                'Probabilité maximale annoncée, séparée entre prédictions correctes et erreurs. Un modèle bien calibré concentre ses erreurs à gauche.',
                'Stated maximum probability, split between correct predictions and errors. A well-calibrated model keeps its errors on the left.'
              )}
              actions={
                <Segmented
                  value={confSplit}
                  onChange={setConfSplit}
                  options={[
                    { value: 'cv', label: 'CV (1 167)' },
                    { value: 'test', label: 'Test (128)' }
                  ]}
                />
              }
            >
              {confidenceConfig && confidence ? (
                <>
                  <ChartBox config={confidenceConfig} height={248} />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {t('Confiance moyenne', 'Mean confidence')} — {t('correctes', 'correct')} :{' '}
                    <span className="font-medium text-foreground">{n(confidence.mean_right, 3)}</span>
                    {' · '}
                    {t('erreurs', 'wrong')} :{' '}
                    <span className="font-medium text-foreground">{n(confidence.mean_wrong, 3)}</span>
                  </p>
                </>
              ) : (
                <EmptyState title={t('Pas de prédictions pour ce jeu.', 'No predictions for this split.')} />
              )}
            </Card>
          </div>

          {/* ---- Par classe ------------------------------------------------- */}
          <div id="par-classe" className="scroll-mt-20">
            <Card
              title={t('Scores par classe', 'Per-class scores')}
              subtitle={t(
                'Precision : de ceux annoncés, combien sont justes. Recall : de ceux présents, combien sont retrouvés. F1 : leur équilibre. Basculez entre CV et test.',
                'Precision: of those announced, how many are right. Recall: of those present, how many are found. F1: their balance. Switch between CV and test.'
              )}
              actions={
                <Segmented
                  value={classSplit}
                  onChange={setClassSplit}
                  options={[
                    { value: 'cv', label: 'CV' },
                    { value: 'test', label: 'Test' }
                  ]}
                />
              }
              bodyClassName="p-0"
            >
              <div className="border-b p-4 sm:p-5">
                {perClassConfig ? (
                  <ChartBox config={perClassConfig} height={252} />
                ) : (
                  <EmptyState title={t('Pas de scores par classe.', 'No per-class scores.')} />
                )}
              </div>
              <ClassTable
                rows={classRows ?? []}
                title={classSplit === 'cv' ? t('Classe — CV', 'Class — CV') : t('Classe — test', 'Class — test')}
              />
            </Card>
          </div>

          {/* ---- Erreurs : matrices de confusion ---------------------------- */}
          <div id="erreurs" className="scroll-mt-20">
            <Card
              title={t('Matrices de confusion — où sont les erreurs ?', 'Confusion matrices — where are the errors?')}
              subtitle={t(
                'Lignes = vraie classe, colonnes = classe prédite. La diagonale verte est correcte ; les cellules roses sont les confusions à corriger.',
                'Rows = true class, columns = predicted class. The green diagonal is correct; pink cells are the confusions to fix.'
              )}
              actions={
                <Segmented
                  value={cmMode}
                  onChange={setCmMode}
                  options={[
                    { value: 'count', label: t('Nombres', 'Counts') },
                    { value: 'pct', label: t('Ligne %', 'Row %') }
                  ]}
                />
              }
            >
              <div className="grid gap-6 md:grid-cols-2">
                <div>
                  <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {t('Validation croisée (OOF)', 'Cross-validation (OOF)')}
                  </p>
                  <ConfusionMatrix matrix={detail.cv.confusion} classes={classes} mode={cmMode} />
                </div>
                <div>
                  <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {t('Jeu de test', 'Test set')}
                  </p>
                  <ConfusionMatrix matrix={detail.test.confusion} classes={classes} mode={cmMode} />
                </div>
              </div>
            </Card>
          </div>

          {/* ---- Fiabilité : ROC + calibration ------------------------------ */}
          <div id="fiabilite" className="scroll-mt-20">
            <div className="grid gap-4 xl:grid-cols-2">
              <Card
                title={t('Courbes ROC par classe', 'ROC curves per class')}
                subtitle={t(
                  rocData?.macro_auc
                    ? `Capacité à séparer chaque classe des autres. Plus la courbe colle le coin haut-gauche, mieux c’est. AUC macro : ${n(rocData.macro_auc, 3)}.`
                    : 'Capacité à séparer chaque classe des autres (one-vs-rest).'
                ,)}
                actions={
                  <Segmented
                    value={rocSplit}
                    onChange={setRocSplit}
                    options={[
                      { value: 'cv', label: 'CV' },
                      { value: 'test', label: 'Test' }
                    ]}
                  />
                }
              >
                {rocConfig && rocData ? (
                  <>
                    <ChartBox config={rocConfig} height={300} />
                    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      {rocData.per_class.map((curve, index) => (
                        <li key={curve.class} className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ background: CLASS_COLORS[index % CLASS_COLORS.length] }}
                          />
                          {shortClass(curve.class)} · AUC{' '}
                          <span className="font-medium text-foreground">{n(curve.auc, 3)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <EmptyState title={t('Courbes ROC indisponibles.', 'ROC curves not available.')} />
                )}
              </Card>

              <Card
                title={t('Calibration — la confiance est-elle honnête ?', 'Calibration — is the confidence honest?')}
                subtitle={t(
                  detail.calibration?.ece !== undefined && detail.calibration?.ece !== null
                    ? `Quand le modèle annonce 90 %, il a raison environ 90 % du temps si la courbe suit la diagonale. Écart moyen (ECE) : ${n(detail.calibration.ece, 3)}.`
                    : 'Quand le modèle annonce 90 %, il a raison environ 90 % du temps si la courbe suit la diagonale.'
                )}
              >
                {calibrationConfig ? (
                  <ChartBox config={calibrationConfig} height={300} />
                ) : (
                  <EmptyState title={t('Calibration indisponible.', 'Calibration not available.')} />
                )}
              </Card>
            </div>
          </div>

          {/* ---- Classement : position parmi tous les modèles --------------- */}
          <div id="classement" className="scroll-mt-20">
            <Card
              title={t('Ce modèle parmi tous les autres', 'This model among all the others')}
              subtitle={t(
                'Exactitude CV de chaque modèle, triée. Le vôtre est en vert ; cliquez sur un autre nom pour l’inspecter à sa place.',
                'Every model’s CV accuracy, sorted. Yours is green; click another name to inspect it instead.'
              )}
            >
              {contextConfig ? (
                <ChartBox config={contextConfig} height={Math.max(300, ranking.length * 27 + 30)} />
              ) : (
                <EmptyState title={t('Classement indisponible.', 'Ranking not available.')} />
              )}
            </Card>
          </div>

          {detail.attention && (
            <Card
              title={t('Poids d’attention du modèle joint', 'Joint model attention weights')}
              subtitle={t(
                'Poids moyens sur le jeu de test, lus directement dans les fichiers JOINT.',
                'Mean weights on the test set, read directly from the JOINT files.'
              )}
            >
              {attentionConfig ? (
                <>
                  <ChartBox config={attentionConfig} height={260} />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {t('Global', 'Overall')} : VGG16-BN{' '}
                    <span className="font-medium text-foreground">{n(detail.attention.overall[0], 3)}</span>
                    {' · '}ViT-B/16{' '}
                    <span className="font-medium text-foreground">{n(detail.attention.overall[1], 3)}</span>
                  </p>
                </>
              ) : (
                <EmptyState title={t('Pas de poids d’attention.', 'No attention weights.')} />
              )}
            </Card>
          )}

          {detail.result_image && (
            <details className="group overflow-hidden rounded-lg border bg-card shadow-sm">
              <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5 text-[13px] font-semibold [&::-webkit-details-marker]:hidden sm:px-5">
                {t('Figure générée par le notebook', 'Figure generated by the notebook')}
                <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t">
                <img
                  src={assetUrl(detail.result_image)}
                  alt={t('Résultat du modèle', 'Model result')}
                  className="w-full"
                />
              </div>
            </details>
          )}
        </div>
      )}
    </>
  )
}
