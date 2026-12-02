import { useEffect, useMemo, useState } from 'react'
import { Eye, EyeOff, GitCompareArrows, Layers3 } from 'lucide-react'
import { get, postJson } from '../api.js'
import { ChartBox, groupedBarConfig } from '../charts.jsx'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Button } from '../components/ui/button.jsx'
import { Checkbox } from '../components/ui/checkbox.jsx'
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
  Alert,
  Card,
  ConfusionMatrix,
  EmptyState,
  ErrorBox,
  Loading,
  TYPE_COLORS,
  TypeBadge
} from '../ui.jsx'
import { cn } from '../lib/utils.js'

const METHODS = [
  { value: 'soft', fr: 'Vote souple — moyenne des probabilités', en: 'Soft vote — mean probability' },
  { value: 'hard', fr: 'Vote dur — majorité des classes', en: 'Hard vote — majority class' },
  { value: 'weighted', fr: 'Pondéré par l’exactitude CV', en: 'Weighted by CV accuracy' }
]

function pText(value, n) {
  if (value === null || value === undefined) return '—'
  if (value < 0.001) return '< 0,001'
  return n(value, 3)
}

function shortModel(name) {
  return name
    .replace('Proposed: joint fine-tuned attention (VGG16-BN+ViT-B/16)', 'Proposed joint')
    .replace('Late fusion soft (all fine-tuned)', 'LF soft (all)')
    .replace('Late fusion hard vote (all fine-tuned)', 'LF hard (all)')
    .replace('Late fusion weighted (VGG+ViT+Swin)', 'LF weighted')
    .replace('Late fusion soft (CNNs)', 'LF soft (CNN)')
    .replace('Stacking (LogReg, all fine-tuned)', 'Stacking')
    .replace('Attention fusion (VGG16-BN+ViT-B/16)', 'Att. fusion')
    .replace('Attention fusion (VGG16-BN+ViT-B/16+Swin-T)', 'Att. fusion (3)')
    .replace('Early fusion (VGG16-BN+ViT-B/16)', 'Early fusion')
    .replace('Early fusion (VGG16-BN+ViT-B/16+Swin-T)', 'Early fusion (3)')
}

function SmallMetric({ label, value, hint }) {
  return (
    <div className="rounded-md border bg-muted/20 px-3 py-2.5">
      <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-[10px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

export default function Lab() {
  const { t, n } = useI18n()

  const [models, setModels] = useState([])
  const [classes, setClasses] = useState([])
  const [error, setError] = useState(null)

  const [modelA, setModelA] = useState('')
  const [modelB, setModelB] = useState('')
  const [pair, setPair] = useState(null)
  const [pairError, setPairError] = useState(null)

  const [selected, setSelected] = useState([])
  const [method, setMethod] = useState('soft')
  const [ensemble, setEnsemble] = useState(null)
  const [ensembleError, setEnsembleError] = useState(null)
  const [ensembleBusy, setEnsembleBusy] = useState(false)

  const [disagreement, setDisagreement] = useState(null)
  const [hard, setHard] = useState(null)
  const [showHeatmap, setShowHeatmap] = useState(false)

  useEffect(() => {
    Promise.all([get('/api/models'), get('/api/disagreement'), get('/api/hard-images')])
      .then(([list, matrix, hardImages]) => {
        setModels(list.models)
        setClasses(list.classes)
        setDisagreement(matrix)
        setHard(hardImages)
        const ordered = [...list.models].sort((a, b) => b.cv_mean - a.cv_mean)
        setModelA(ordered[0]?.name ?? '')
        setModelB(ordered[1]?.name ?? '')
        const defaults = ['VGG16-BN', 'ViT-B/16', 'Swin-T'].filter((name) =>
          list.models.some((model) => model.name === name)
        )
        setSelected(defaults.length ? defaults : ordered.slice(0, 3).map((model) => model.name))
      })
      .catch(setError)
  }, [])

  useEffect(() => {
    if (!modelA || !modelB || modelA === modelB) {
      setPair(null)
      return
    }
    setPairError(null)
    postJson('/api/compare', { model_a: modelA, model_b: modelB })
      .then(setPair)
      .catch(setPairError)
  }, [modelA, modelB])

  useEffect(() => {
    if (!selected.length) {
      setEnsemble(null)
      return undefined
    }
    setEnsembleBusy(true)
    setEnsembleError(null)
    const timer = setTimeout(() => {
      postJson('/api/ensemble', { models: selected, method })
        .then(setEnsemble)
        .catch(setEnsembleError)
        .finally(() => setEnsembleBusy(false))
    }, 160)
    return () => clearTimeout(timer)
  }, [selected, method])

  const toggleModel = (name) => {
    setSelected((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
    )
  }

  const topDisagreements = useMemo(() => {
    if (!disagreement) return []
    const pairs = []
    disagreement.models.forEach((nameA, i) => {
      disagreement.models.forEach((nameB, j) => {
        if (j <= i) return
        pairs.push({ a: nameA, b: nameB, value: disagreement.matrix[i][j] })
      })
    })
    return pairs.sort((x, y) => y.value - x.value).slice(0, 5)
  }, [disagreement])

  const hardConfig = useMemo(() => {
    if (!hard?.histogram?.length) return null
    return groupedBarConfig({
      labels: hard.histogram.map((_, index) => `${index}`),
      datasets: [
        {
          label: t('Images', 'Images'),
          data: hard.histogram,
          backgroundColor: '#f59e0b'
        }
      ],
      yTitle: t('Nombre d’images', 'Number of images'),
      percentage: false
    })
  }, [hard, t])

  const disagreementMax = useMemo(() => {
    if (!disagreement) return 1
    return Math.max(1, ...disagreement.matrix.flat())
  }, [disagreement])

  return (
    <>
      <PageHeader
        title={t('Comparer & ensembles', 'Compare & ensembles')}
        description={t(
          'Tout est calculé à partir des prédictions hors-pli déjà enregistrées. Aucun poids de modèle n’est nécessaire.',
          'Everything is computed from the stored out-of-fold predictions. No model weights are needed.'
        )}
      />

      <ErrorBox error={error} />

      <div className="space-y-4">
        <Card
          title={t('Comparaison par paire', 'Pair comparison')}
          subtitle={t(
            'Test de McNemar exact sur les 1167 prédictions hors-pli.',
            'Exact McNemar test on the 1167 out-of-fold predictions.'
          )}
          actions={<GitCompareArrows className="h-4 w-4 text-muted-foreground/70" />}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-muted-foreground">{t('Modèle A', 'Model A')}</p>
              <Select value={modelA} onValueChange={setModelA}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder={t('Choisir…', 'Choose…')} />
                </SelectTrigger>
                <SelectContent className="max-h-[320px] w-[min(92vw,420px)]">
                  {models.map((model) => (
                    <SelectItem key={model.name} value={model.name} className="text-xs" disabled={model.name === modelB}>
                      {model.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium text-muted-foreground">{t('Modèle B', 'Model B')}</p>
              <Select value={modelB} onValueChange={setModelB}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder={t('Choisir…', 'Choose…')} />
                </SelectTrigger>
                <SelectContent className="max-h-[320px] w-[min(92vw,420px)]">
                  {models.map((model) => (
                    <SelectItem key={model.name} value={model.name} className="text-xs" disabled={model.name === modelA}>
                      {model.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-4">
            <ErrorBox error={pairError} />
            {!pair && !pairError && <Loading label={t('Calcul en cours…', 'Computing…')} />}
            {pair && (
              <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
                <Table className="min-w-[300px]">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="h-8 w-[110px]" />
                      <TableHead className="h-8 text-right">{t('B a raison', 'B is right')}</TableHead>
                      <TableHead className="h-8 text-right">{t('B se trompe', 'B is wrong')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell className="py-2 text-[11px] font-medium">{t('A a raison', 'A is right')}</TableCell>
                      <TableCell className="py-2 text-right font-medium tabular-nums">{pair.table.both_right}</TableCell>
                      <TableCell className="py-2 text-right tabular-nums">{pair.table.a_only}</TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="py-2 text-[11px] font-medium">{t('A se trompe', 'A is wrong')}</TableCell>
                      <TableCell className="py-2 text-right tabular-nums">{pair.table.b_only}</TableCell>
                      <TableCell className="py-2 text-right tabular-nums">{pair.table.both_wrong}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>

                <div className="space-y-3">
                  <Alert tone={pair.mcnemar.significant ? 'good' : 'info'}>
                    <strong>
                      {pair.mcnemar.significant
                        ? t('La différence EST significative.', 'The difference IS significant.')
                        : t('La différence N’EST PAS significative.', 'The difference is NOT significant.')}
                    </strong>
                    <p className="mt-1">
                      {t('Test de McNemar exact, p =', 'Exact McNemar test, p =')}{' '}
                      <span className="font-medium">{pText(pair.mcnemar.p_value, n)}</span>
                      {' · '}
                      {pair.mcnemar.discordant} {t('paires discordantes', 'discordant pairs')}.
                    </p>
                  </Alert>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {t(
                      `${pair.model_a} corrige ${pair.mcnemar.a_only} images que ${pair.model_b} rate, mais en casse ${pair.mcnemar.b_only} qu’il réussissait.`,
                      `${pair.model_a} fixes ${pair.mcnemar.a_only} images that ${pair.model_b} misses, but breaks ${pair.mcnemar.b_only} it got right.`
                    )}
                  </p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground/80">
                    {t(
                      'Le test exact compare uniquement les images où les deux modèles ne sont pas d’accord. p < 0,05 est souvent considéré comme significatif, mais avec un si petit jeu de test, restez prudent.',
                      'The exact test only compares images where the two models disagree. p < 0.05 is often called significant, but with such a small test set, stay cautious.'
                    )}
                  </p>
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card
          title={t('Désaccords entre modèles', 'Disagreement between models')}
          subtitle={t(
            'Pourcentage d’images OOF où deux modèles prédisent des classes différentes.',
            'Percentage of OOF images where two models predict different classes.'
          )}
          actions={
            <Button variant="outline" size="sm" onClick={() => setShowHeatmap((value) => !value)}>
              {showHeatmap ? <EyeOff /> : <Eye />}
              {showHeatmap ? t('Masquer', 'Hide') : t('Afficher la matrice', 'Show matrix')}
            </Button>
          }
        >
          {!disagreement && <Loading />}
          {disagreement && (
            <div className="space-y-4">
              {showHeatmap && (
                <div className="overflow-x-auto scrollbar-thin">
                  <div
                    className="inline-grid gap-px"
                    style={{
                      gridTemplateColumns: `minmax(180px, 230px) repeat(${disagreement.models.length}, 20px)`
                    }}
                  >
                    <div />
                    {disagreement.models.map((name) => (
                      <div key={`head-${name}`} className="flex h-28 items-end justify-center overflow-hidden">
                        <span
                          className="rotate-180 whitespace-nowrap text-[9px] text-muted-foreground [writing-mode:vertical-rl]"
                          title={name}
                        >
                          {shortModel(name)}
                        </span>
                      </div>
                    ))}
                    {disagreement.models.map((rowName, i) => (
                      <Row
                        key={rowName}
                        rowName={rowName}
                        values={disagreement.matrix[i]}
                        names={disagreement.models}
                        max={disagreementMax}
                        n={n}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                <span>0 %</span>
                <span className="h-1.5 w-32 rounded-full bg-gradient-to-r from-rose-500/5 to-rose-500/80" />
                <span>{n(disagreementMax, 1)} %</span>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  {t('Les 5 paires les plus en désaccord', 'Top 5 most disagreeing pairs')}
                </p>
                <ul className="space-y-1.5">
                  {topDisagreements.map((item) => (
                    <li key={`${item.a}-${item.b}`} className="flex items-baseline justify-between gap-4 text-xs">
                      <span className="min-w-0 truncate text-muted-foreground" title={`${item.a} ↔ ${item.b}`}>
                        {item.a} <span className="text-muted-foreground/50">↔</span> {item.b}
                      </span>
                      <span className="shrink-0 font-medium tabular-nums">{n(item.value, 1)} %</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </Card>

        <Card
          title={t('Constructeur d’ensemble', 'Ensemble builder')}
          subtitle={t(
            'Cochez des modèles, choisissez une règle : l’exactitude CV et le test sont recalculés immédiatement.',
            'Tick models, choose a rule: CV and test accuracy are recomputed instantly.'
          )}
          actions={
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" onClick={() => setSelected(models.map((model) => model.name))}>
                {t('Tout', 'All')}
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSelected([])}>
                {t('Rien', 'None')}
              </Button>
            </div>
          }
        >
          {!models.length && <Loading />}
          {models.length > 0 && (
            <div className="space-y-4">
              <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {models.map((model) => {
                  const enabled = Boolean(model.has_oof)
                  const checked = selected.includes(model.name)
                  const toggle = () => {
                    if (enabled) toggleModel(model.name)
                  }
                  return (
                    <div
                      key={model.name}
                      role="checkbox"
                      aria-checked={checked}
                      aria-disabled={!enabled}
                      tabIndex={enabled ? 0 : -1}
                      onClick={toggle}
                      onKeyDown={(event) => {
                        if (enabled && (event.key === 'Enter' || event.key === ' ')) {
                          event.preventDefault()
                          toggle()
                        }
                      }}
                      className={cn(
                        'flex items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
                        enabled ? 'cursor-pointer hover:bg-muted/40' : 'cursor-not-allowed opacity-45',
                        checked && enabled && 'border-primary/40 bg-primary/[0.04]'
                      )}
                      title={enabled ? model.name : t('Pas de prédictions OOF', 'No OOF predictions')}
                    >
                      <Checkbox
                        checked={checked}
                        disabled={!enabled}
                        onClick={(event) => event.stopPropagation()}
                        onCheckedChange={toggle}
                        className="mt-0.5"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium" title={model.name}>{model.name}</p>
                        <p className="mt-0.5 text-[10px] text-muted-foreground">
                          {model.type} · CV {n(model.cv_mean, 2)} %
                        </p>
                      </div>
                    </div>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full space-y-1.5 sm:w-80">
                  <p className="text-[11px] font-medium text-muted-foreground">{t('Règle de fusion', 'Fusion rule')}</p>
                  <Select value={method} onValueChange={setMethod}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {METHODS.map((item) => (
                        <SelectItem key={item.value} value={item.value} className="text-xs">
                          {t(item.fr, item.en)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {ensembleBusy && <Loading label={t('Calcul…', 'Computing…')} />}
              </div>

              <ErrorBox error={ensembleError} />

              {ensemble && (
                <div className="space-y-4">
                  <div className="grid grid-cols-3 gap-3">
                    <SmallMetric
                      label={t('Exactitude CV', 'CV accuracy')}
                      value={`${n(ensemble.cv.mean, 2)} %`}
                      hint={`± ${n(ensemble.cv.std, 2)}`}
                    />
                    <SmallMetric
                      label={t('Exactitude test', 'Test accuracy')}
                      value={`${n(ensemble.test.acc, 2)} %`}
                      hint={
                        ensemble.test.available
                          ? `IC 95 % [${n(ensemble.test.ci_low, 1)}–${n(ensemble.test.ci_high, 1)}]`
                          : t('test indisponible', 'test unavailable')
                      }
                    />
                    <SmallMetric
                      label={t('Modèles', 'Models')}
                      value={ensemble.models.length}
                      hint={t('dans l’ensemble', 'in the ensemble')}
                    />
                  </div>

                  {ensemble.comparison && (
                    <Alert tone={ensemble.comparison.significant ? 'good' : 'info'}>
                      <strong>
                        {t('Comparaison avec le meilleur modèle seul', 'Comparison with the best single model')} :{' '}
                        {ensemble.comparison.best_single}
                      </strong>
                      <p className="mt-1 text-xs leading-relaxed">
                        {t('McNemar exact, p =', 'Exact McNemar, p =')}{' '}
                        <span className="font-medium">{pText(ensemble.comparison.p_value, n)}</span>
                        {' — '}
                        {ensemble.comparison.significant
                          ? t('différence significative', 'significant difference')
                          : t('différence non significative', 'difference not significant')}.{' '}
                        {t(
                          `L’ensemble corrige ${ensemble.comparison.a_only} images et en casse ${ensemble.comparison.b_only}.`,
                          `The ensemble fixes ${ensemble.comparison.a_only} images and breaks ${ensemble.comparison.b_only}.`
                        )}
                      </p>
                    </Alert>
                  )}

                  <div className="grid gap-6 md:grid-cols-2">
                    <div>
                      <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                        {t('Matrice — CV', 'Matrix — CV')}
                      </p>
                      <ConfusionMatrix matrix={ensemble.cv.confusion} classes={classes} />
                    </div>
                    <div>
                      <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                        {t('Matrice — test', 'Matrix — test')}
                      </p>
                      {ensemble.test.available ? (
                        <ConfusionMatrix matrix={ensemble.test.confusion} classes={classes} />
                      ) : (
                        <EmptyState title={t('Prédictions test manquantes.', 'Test predictions missing.')} />
                      )}
                    </div>
                  </div>
                </div>
              )}

              {!selected.length && (
                <EmptyState title={t('Sélectionnez au moins un modèle.', 'Select at least one model.')} />
              )}
            </div>
          )}
        </Card>

        <div className="grid gap-4 xl:grid-cols-2">
          <Card
            title={t('Images difficiles', 'Hard images')}
            subtitle={t(
              'Nombre de modèles qui se trompent sur chaque image OOF.',
              'How many models get each OOF image wrong.'
            )}
          >
            {hardConfig ? <ChartBox config={hardConfig} height={300} /> : <Loading />}
          </Card>

          <Card
            title={t('Presque personne ne les trouve', 'Almost nobody gets these')}
            subtitle={t(
              'Images ratées par presque tous les modèles — de vrais cas limites.',
              'Images missed by nearly every model — genuine edge cases.'
            )}
            actions={<Layers3 className="h-4 w-4 text-muted-foreground/70" />}
          >
            {hard ? (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <SmallMetric
                    label={`${t('Images ratées par ≥', 'Images missed by ≥')} ${hard.threshold}`}
                    value={hard.near_miss}
                    hint={`${t('modèles sur', 'models out of')} ${hard.models}`}
                  />
                  <SmallMetric
                    label={t('Images OOF', 'OOF images')}
                    value={hard.total}
                    hint={t('prédites une seule fois', 'predicted exactly once')}
                  />
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t(
                    'Un grand nombre de modèles qui échouent sur la même image suggère une image ambiguë ou mal étiquetée, pas seulement un modèle faible.',
                    'Many models failing on the same image suggests an ambiguous or mislabelled image, not just a weak model.'
                  )}
                </p>
              </div>
            ) : (
              <Loading />
            )}
          </Card>
        </div>
      </div>
    </>
  )
}

function Row({ rowName, values, names, max, n }) {
  return (
    <>
      <div className="truncate py-0.5 pr-3 text-[10px] leading-[20px] text-muted-foreground" title={rowName}>
        {rowName}
      </div>
      {values.map((value, index) => {
        const self = rowName === names[index]
        const alpha = value === 0 ? 0 : 5 + 70 * (value / max)
        return (
          <div
            key={`${rowName}-${names[index]}`}
            className={cn('h-5 w-5 rounded-[3px]', self && 'bg-muted/40')}
            style={{
              background: self || alpha === 0
                ? undefined
                : `color-mix(in srgb, #f43f5e ${alpha}%, transparent)`
            }}
            title={`${rowName} ↔ ${names[index]} : ${n(value, 2)} %`}
          />
        )
      })}
    </>
  )
}
