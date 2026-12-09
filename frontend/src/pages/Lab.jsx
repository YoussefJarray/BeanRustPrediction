import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Crown,
  Eye,
  EyeOff,
  Flag,
  GitCompareArrows,
  Layers3,
  Scale,
  Trophy
} from 'lucide-react'
import { get, postJson } from '../api.js'
import { ChartBox, groupedBarConfig, lineConfig } from '../charts.jsx'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../components/ui/tabs.jsx'
import { useI18n } from '../i18n.jsx'
import {
  Alert,
  Card,
  ConfusionMatrix,
  EmptyState,
  ErrorBox,
  Loading,
  RankChip,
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

// ---------------------------------------------------------------------------
// Verdict banner: the answer first, the statistics second.
// verdict: 'clear_win' | 'narrow_lead' | 'tie'
// ---------------------------------------------------------------------------
function VerdictBanner({ verdict, winnerName, loserName, marginImages, marginPoints, pValue, discordant, n, t, subject }) {
  const isTie = verdict === 'tie' || !winnerName
  const isClear = verdict === 'clear_win'
  const Icon = isTie ? Scale : isClear ? Trophy : Flag
  const tone = isTie
    ? 'border-slate-400/30 bg-slate-500/[0.06]'
    : isClear
      ? 'border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.10] to-card'
      : 'border-amber-500/30 bg-gradient-to-br from-amber-500/[0.10] to-card'
  const iconTone = isTie
    ? 'bg-slate-500/15 text-slate-600 dark:text-slate-300'
    : isClear
      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'

  const headline = isTie
    ? t('Égalité — aucun ne domine', 'Dead heat — neither model dominates')
    : isClear
      ? t(`${winnerName} gagne, nettement`, `${winnerName} wins — clearly`)
      : t(`Avantage pour ${winnerName} — trop serré pour trancher`, `Edge to ${winnerName} — too close to call`)

  const detail = isTie
    ? t(
        `Sur les ${discordant} images où ils ne sont pas d’accord, chacun en corrige exactement ${marginImages === 0 ? discordant / 2 : '—'}. McNemar p = ${pText(pValue, n)} : rien ne les sépare.`,
        `On the ${discordant} images where they disagree, each fixes exactly the same number. McNemar p = ${pText(pValue, n)}: nothing separates them.`
      )
    : t(
        `${winnerName} corrige ${Math.abs(marginImages)} images de plus que ${loserName ?? t('l’autre modèle', 'the other model')} au net (${subject} : ${marginImages > 0 ? '+' : ''}${n(marginImages, 0)} images, ${marginPoints > 0 ? '+' : ''}${n(marginPoints, 2)} pt en exactitude OOF). McNemar p = ${pText(pValue, n)} — ${isClear ? 'différence significative.' : 'pas encore significative : prudence.'}`,
        `${winnerName} fixes ${Math.abs(marginImages)} more images than ${loserName ?? t('the other model', 'the other model')} on net (${subject}: ${marginImages > 0 ? '+' : ''}${n(marginImages, 0)} images, ${marginPoints > 0 ? '+' : ''}${n(marginPoints, 2)} pt of OOF accuracy). McNemar p = ${pText(pValue, n)} — ${isClear ? 'a significant difference.' : 'not significant yet: stay cautious.'}`
      )

  return (
    <div className={cn('relative overflow-hidden rounded-xl border p-5 shadow-sm sm:p-6', tone)}>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className={cn('flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl', iconTone)}>
          <Icon className="h-7 w-7" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
            {t('Verdict', 'Verdict')}
          </p>
          <h3 className="mt-1 break-words text-xl font-semibold tracking-tight sm:text-2xl">{headline}</h3>
          <p className="mt-1.5 max-w-3xl text-[13px] leading-relaxed text-muted-foreground">{detail}</p>
        </div>
        {!isTie && (
          <div className="shrink-0 text-left sm:text-right">
            <p className="text-3xl font-bold tabular-nums tracking-tight">
              {marginImages > 0 ? '+' : ''}
              {n(marginImages, 0)}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {t('images nettes · ', 'net images · ')}
              {marginPoints > 0 ? '+' : ''}
              {n(marginPoints, 2)} pt
            </p>
          </div>
        )}
      </div>
    </div>
  )
}

// One side of the A-vs-B scoreboard.
function SideCard({ model, rank, total, isWinner, n, t }) {
  if (!model) return <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">—</div>
  const rows = [
    {
      label: t('Exactitude CV', 'CV accuracy'),
      value: `${n(model.cv_mean, 2)} %`,
      hint: `± ${n(model.cv_std, 2)}`,
      better: 'cv_mean'
    },
    {
      label: t('Exactitude test', 'Test accuracy'),
      value: `${n(model.test_acc, 2)} %`,
      hint: model.test_ci ? `[${n(model.test_ci[0], 1)}–${n(model.test_ci[1], 1)}]` : '',
      better: 'test_acc'
    },
    {
      label: t('F1 macro CV', 'CV macro-F1'),
      value: n(model.cv_macro_f1, 3),
      better: 'cv_macro_f1'
    },
    {
      label: t('F1 macro test', 'Test macro-F1'),
      value: n(model.test_macro_f1, 3),
      better: 'test_macro_f1'
    },
    {
      label: t('Paramètres', 'Parameters'),
      value: model.params_m ? `${n(model.params_m, 1)} M` : '—'
    },
    {
      label: t('Temps d’entraînement', 'Training time'),
      value: model.train_min ? `${n(model.train_min, 1)} min` : '—'
    }
  ]
  return (
    <div
      className={cn(
        'relative rounded-xl border bg-card p-4 shadow-sm sm:p-5',
        isWinner && 'border-emerald-500/45 ring-1 ring-emerald-500/25'
      )}
    >
      {isWinner && (
        <span className="absolute -top-3 right-4 inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-300">
          <Crown className="h-3 w-3" aria-hidden="true" />
          {t('Gagnant', 'Winner')}
        </span>
      )}
      <div className="flex items-start gap-2.5">
        {rank > 0 && <RankChip rank={rank} total={total} />}
        <div className="min-w-0">
          <h3 className="break-words text-[15px] font-semibold leading-snug tracking-tight" title={model.name}>
            {model.name}
          </h3>
          <div className="mt-1.5">
            <TypeBadge type={model.type} />
          </div>
        </div>
      </div>
      <dl className="mt-4 divide-y">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-[11px] text-muted-foreground">{row.label}</dt>
            <dd className="shrink-0 text-right text-[13px] font-semibold tabular-nums">
              {row.value}
              {row.hint && (
                <span className="ml-1.5 text-[10px] font-normal text-muted-foreground">{row.hint}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

export default function Lab({ defaultTab = 'pair' }) {
  const { t, n } = useI18n()
  const [searchParams] = useSearchParams()

  const [tab, setTab] = useState(defaultTab)
  useEffect(() => setTab(defaultTab), [defaultTab])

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
        const wanted = [searchParams.get('a'), searchParams.get('b')].filter(Boolean)
        const valid = wanted.filter((name) => list.models.some((model) => model.name === name))
        setModelA(valid[0] ?? ordered[0]?.name ?? '')
        setModelB(valid[1] ?? ordered[1]?.name ?? '')
        const defaults = ['VGG16-BN', 'ViT-B/16', 'Swin-T'].filter((name) =>
          list.models.some((model) => model.name === name)
        )
        setSelected(defaults.length ? defaults : ordered.slice(0, 3).map((model) => model.name))
      })
      .catch(setError)
    // Initial A/B may come from ?a=&b= links (model page, leaderboard).
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const ranked = useMemo(
    () => [...models].sort((a, b) => (b.cv_mean ?? -Infinity) - (a.cv_mean ?? -Infinity)),
    [models]
  )
  const rankOf = useMemo(
    () => Object.fromEntries(ranked.map((model, index) => [model.name, index + 1])),
    [ranked]
  )
  const byName = useMemo(() => Object.fromEntries(models.map((model) => [model.name, model])), [models])
  const sideA = byName[modelA]
  const sideB = byName[modelB]

  // Verdict: prefer the backend fields, fall back to deriving from the 2×2 table.
  const verdictInfo = useMemo(() => {
    if (!pair) return null
    const winner =
      pair.winner ?? (pair.table.a_only === pair.table.b_only ? 'tie' : pair.table.a_only > pair.table.b_only ? 'a' : 'b')
    const winnerName = winner === 'a' ? pair.model_a : winner === 'b' ? pair.model_b : null
    const loserName = winner === 'a' ? pair.model_b : winner === 'b' ? pair.model_a : null
    return {
      winner,
      winnerName,
      loserName,
      verdict: pair.verdict ?? (winner === 'tie' ? 'tie' : pair.mcnemar.significant ? 'clear_win' : 'narrow_lead'),
      marginImages: pair.margin_images ?? pair.table.a_only - pair.table.b_only,
      marginPoints: pair.margin_points ?? (100 * (pair.table.a_only - pair.table.b_only)) / pair.n,
      signedMargin: Math.abs(pair.table.a_only - pair.table.b_only)
    }
  }, [pair])

  const headToHeadChart = useMemo(() => {
    if (!ensemble?.cv?.per_fold?.length || !ensemble.comparison?.best_per_fold?.length) return null
    return lineConfig({
      labels: ensemble.cv.per_fold.map((_, index) => t(`Pli ${index + 1}`, `Fold ${index + 1}`)),
      datasets: [
        {
          label: t('Ensemble', 'Ensemble'),
          data: ensemble.cv.per_fold,
          borderColor: '#059669',
          backgroundColor: '#059669'
        },
        {
          label: ensemble.comparison.best_single,
          data: ensemble.comparison.best_per_fold,
          borderColor: '#71717a',
          backgroundColor: '#71717a',
          borderDash: [5, 4]
        }
      ],
      yTitle: t('Exactitude CV (%)', 'CV accuracy (%)')
    })
  }, [ensemble, t])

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

  const bestCnn = ranked.find((model) => model.type === 'CNN')
  const bestTransformer = ranked.find((model) => model.type === 'Transformer')
  const presets = [
    {
      key: 'top2',
      fr: 'N°1 vs N°2 du CV',
      en: '#1 vs #2 on CV',
      a: ranked[0]?.name,
      b: ranked[1]?.name
    },
    {
      key: 'cnn-vs-transformer',
      fr: 'Meilleur CNN vs meilleur Transformer',
      en: 'Best CNN vs best Transformer',
      a: bestCnn?.name,
      b: bestTransformer?.name
    },
    {
      key: 'vgg-vit',
      fr: 'VGG16-BN vs ViT-B/16',
      en: 'VGG16-BN vs ViT-B/16',
      a: 'VGG16-BN',
      b: 'ViT-B/16'
    }
  ].filter((preset) => preset.a && preset.b && preset.a !== preset.b)

  const titles = {
    pair: {
      title: t('Face à face : quel modèle gagne ?', 'Head-to-head: which model wins?'),
      description: t(
        'Choisissez deux modèles : le verdict s’affiche en tête, avec la marge réelle et le test de McNemar exact sur les 10 503 prédictions hors-pli (1 167 uniques × 9 augmentations).',
        'Pick two models: the verdict comes first, with the real margin and the exact McNemar test on the 10,503 out-of-fold predictions (1,167 unique × 9 augmentations).'
      )
    },
    ensemble: {
      title: t('Construire un ensemble', 'Build an ensemble'),
      description: t(
        'Cochez des modèles, choisissez une règle de fusion : l’exactitude CV et test est recalculée immédiatement et comparée au meilleur modèle seul.',
        'Tick models, choose a fusion rule: CV and test accuracy are recomputed instantly and compared with the best single model.'
      )
    },
    insights: {
      title: t('Désaccords & cas difficiles', 'Disagreement & hard cases'),
      description: t(
        'Où les modèles ne sont pas d’accord, et quelles images presque personne ne réussit — les cas qui valent une inspection manuelle.',
        'Where models disagree, and which images almost nobody gets right — the cases worth a manual look.'
      )
    }
  }

  const modelSelect = (value, setValue, other, label) => (
    <div className="space-y-1.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <Select value={value} onValueChange={setValue}>
        <SelectTrigger className="h-10 text-xs">
          <SelectValue placeholder={t('Choisir…', 'Choose…')} />
        </SelectTrigger>
        <SelectContent className="max-h-[320px] w-[min(92vw,420px)]">
          {models.map((model) => (
            <SelectItem key={model.name} value={model.name} className="text-xs" disabled={model.name === other}>
              {model.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )

  const composition = pair
    ? [
        {
          key: 'both_right',
          label: t('Les deux ont raison', 'Both right'),
          value: pair.table.both_right,
          color: '#10b981'
        },
        {
          key: 'a_only',
          label: t('A seul corrige B', 'A only (fixes B)'),
          value: pair.table.a_only,
          color: TYPE_COLORS[sideA?.type] ?? '#3b82f6'
        },
        {
          key: 'b_only',
          label: t('B seul corrige A', 'B only (fixes A)'),
          value: pair.table.b_only,
          color: TYPE_COLORS[sideB?.type] ?? '#8b5cf6'
        },
        {
          key: 'both_wrong',
          label: t('Les deux se trompent', 'Both wrong'),
          value: pair.table.both_wrong,
          color: '#f43f5e'
        }
      ]
    : []

  return (
    <>
      <PageHeader
        eyebrow={t('02 · Comparer & décider', '02 · Compare & decide')}
        title={titles[tab].title}
        description={titles[tab].description}
      />

      <ErrorBox error={error} />

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start gap-1 p-1">
          <TabsTrigger value="pair" className="gap-1.5 px-3 py-1.5">
            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Face à face', 'Head-to-head')}
          </TabsTrigger>
          <TabsTrigger value="ensemble" className="gap-1.5 px-3 py-1.5">
            <Layers3 className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Ensembles', 'Ensembles')}
          </TabsTrigger>
          <TabsTrigger value="insights" className="gap-1.5 px-3 py-1.5">
            <Scale className="h-3.5 w-3.5" aria-hidden="true" />
            {t('Désaccords & cas difficiles', 'Disagreement & hard cases')}
          </TabsTrigger>
        </TabsList>

        {/* ================================ FACE À FACE ================================ */}
        <TabsContent value="pair" className="mt-0 space-y-4">
          <Card
            title={t('Choisissez les deux adversaires', 'Choose the two contenders')}
            subtitle={t(
              'Le classement CV de chacun est indiqué — le verdict ci-dessous utilise les prédictions image par image, pas seulement les moyennes.',
              'Each model’s CV rank is shown — the verdict below uses image-by-image predictions, not just the averages.'
            )}
          >
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
              {modelSelect(modelA, setModelA, modelB, t('Modèle A', 'Model A'))}
              <span className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border bg-muted/60 text-[11px] font-bold uppercase text-muted-foreground">
                vs
              </span>
              {modelSelect(modelB, setModelB, modelA, t('Modèle B', 'Model B'))}
            </div>
            {presets.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-medium text-muted-foreground">
                  {t('Comparaisons rapides :', 'Quick match-ups:')}
                </span>
                {presets.map((preset) => (
                  <Button
                    key={preset.key}
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={() => {
                      setModelA(preset.a)
                      setModelB(preset.b)
                    }}
                  >
                    {t(preset.fr, preset.en)}
                  </Button>
                ))}
              </div>
            )}
          </Card>

          <ErrorBox error={pairError} />
          {!pair && !pairError && <Loading label={t('Calcul du verdict…', 'Computing the verdict…')} />}

          {pair && verdictInfo && (
            <>
              <VerdictBanner
                verdict={verdictInfo.verdict}
                winnerName={verdictInfo.winnerName}
                loserName={verdictInfo.loserName}
                marginImages={verdictInfo.marginImages}
                marginPoints={verdictInfo.marginPoints}
                pValue={pair.mcnemar.p_value}
                discordant={pair.mcnemar.discordant}
                n={n}
                t={t}
                subject={t('face à face', 'head-to-head')}
              />

              {/* Scoreboard A vs B */}
              <div className="grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]">
                <SideCard
                  model={sideA}
                  rank={rankOf[modelA] ?? 0}
                  total={models.length}
                  isWinner={verdictInfo.winner === 'a'}
                  n={n}
                  t={t}
                />
                <div className="hidden items-center justify-center md:flex">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full border bg-card text-xs font-bold uppercase text-muted-foreground shadow-sm">
                    vs
                  </span>
                </div>
                <SideCard
                  model={sideB}
                  rank={rankOf[modelB] ?? 0}
                  total={models.length}
                  isWinner={verdictInfo.winner === 'b'}
                  n={n}
                  t={t}
                />
              </div>

              {/* Composition of the 1,167 images */}
              <Card
                title={t('Les 1 167 images, en quatre cases', 'The 1,167 images, in four buckets')}
                subtitle={t(
                  'Seules les cases colorées « A seul » et « B seul » décident du gagnant : ce sont les images où les deux modèles ne sont pas d’accord.',
                  'Only the coloured “A only” and “B only” buckets decide the winner: the images where the two models disagree.'
                )}
              >
                <div className="flex h-9 w-full overflow-hidden rounded-lg border" role="img"
                  aria-label={composition.map((segment) => `${segment.label} : ${segment.value}`).join(' · ')}>
                  {composition.map((segment) => (
                    <div
                      key={segment.key}
                      className="flex items-center justify-center text-[11px] font-semibold text-white transition-[width] duration-300"
                      style={{
                        width: `${(segment.value / pair.n) * 100}%`,
                        background: segment.color,
                        minWidth: segment.value > 0 ? 22 : 0
                      }}
                      title={`${segment.label} : ${segment.value}`}
                    >
                      {segment.value / pair.n > 0.045 ? segment.value : ''}
                    </div>
                  ))}
                </div>
                <ul className="mt-3 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
                  {composition.map((segment) => (
                    <li key={segment.key} className="flex items-start gap-1.5">
                      <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: segment.color }} />
                      <span>
                        <span className="block font-medium text-foreground">{segment.label}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {segment.value} · {n((segment.value / pair.n) * 100, 1)} %
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>

                <div className="mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                  <BucketTile
                    label={t('Les deux ont raison', 'Both right')}
                    value={pair.table.both_right}
                    color="#10b981"
                    note={t('le terrain commun', 'the common ground')}
                  />
                  <BucketTile
                    label={`${shortModel(pair.model_a)} ${t('seul', 'only')}`}
                    prefix={t('Corrige', 'Fixes')}
                    value={pair.table.a_only}
                    color={TYPE_COLORS[sideA?.type] ?? '#3b82f6'}
                    highlight={verdictInfo.winner === 'a'}
                    n={n}
                  />
                  <BucketTile
                    label={`${shortModel(pair.model_b)} ${t('seul', 'only')}`}
                    prefix={t('Corrige', 'Fixes')}
                    value={pair.table.b_only}
                    color={TYPE_COLORS[sideB?.type] ?? '#8b5cf6'}
                    highlight={verdictInfo.winner === 'b'}
                    n={n}
                  />
                  <BucketTile
                    label={t('Les deux se trompent', 'Both wrong')}
                    value={pair.table.both_wrong}
                    color="#f43f5e"
                    note={t('cas vraiment difficiles', 'genuinely hard cases')}
                  />
                </div>

                {/* Discordant tug-of-war */}
                <div className="mt-5 space-y-2 rounded-lg border bg-muted/15 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    {t('Le bras de fer des images discordantes', 'The tug-of-war over discordant images')}
                  </p>
                  <DiscordantBar
                    label={shortModel(pair.model_a)}
                    value={pair.table.a_only}
                    max={Math.max(pair.table.a_only, pair.table.b_only, 1)}
                    color={TYPE_COLORS[sideA?.type] ?? '#3b82f6'}
                    n={n}
                  />
                  <DiscordantBar
                    label={shortModel(pair.model_b)}
                    value={pair.table.b_only}
                    max={Math.max(pair.table.a_only, pair.table.b_only, 1)}
                    color={TYPE_COLORS[sideB?.type] ?? '#8b5cf6'}
                    n={n}
                  />
                  <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
                    {t(
                      `McNemar exact : p = ${pText(pair.mcnemar.p_value, n)} sur ${pair.mcnemar.discordant} paires discordantes. p < 0,05 est la convention « significatif » — mais sur un petit jeu de test, gardez la règle prudente : un écart d’une ou deux images ne prouve rien.`,
                      `Exact McNemar: p = ${pText(pair.mcnemar.p_value, n)} over ${pair.mcnemar.discordant} discordant pairs. p < 0.05 is the usual “significant” line — but on a small test set, one or two images prove nothing.`
                    )}
                  </p>
                </div>
              </Card>
            </>
          )}
        </TabsContent>

        {/* ================================ ENSEMBLES ================================ */}
        <TabsContent value="ensemble" className="mt-0">
          <Card
            title={t('Constructeur d’ensemble', 'Ensemble builder')}
            subtitle={t(
              'Cochez des modèles, choisissez une règle : l’exactitude CV et le test sont recalculés immédiatement, puis comparés au meilleur modèle seul.',
              'Tick models, choose a rule: CV and test accuracy are recomputed instantly, then compared with the best single model.'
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
                          'relative flex items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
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
                            #{rankOf[model.name] ?? '—'} · {model.type} · CV {n(model.cv_mean, 2)} %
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
                  {selected.length > 0 && (
                    <p className="pb-1 text-[11px] text-muted-foreground">
                      {selected.length} {t('modèle(s) sélectionné(s)', 'model(s) selected')}
                    </p>
                  )}
                </div>

                <ErrorBox error={ensembleError} />

                {ensemble && ensemble.comparison && (
                  <VerdictBanner
                    verdict={ensemble.comparison.verdict ?? 'narrow_lead'}
                    winnerName={
                      ensemble.comparison.winner === 'a'
                        ? t('L’ensemble', 'The ensemble')
                        : ensemble.comparison.winner === 'b'
                          ? ensemble.comparison.best_single
                          : null
                    }
                    loserName={
                      ensemble.comparison.winner === 'a'
                        ? ensemble.comparison.best_single
                        : t('L’ensemble', 'The ensemble')
                    }
                    marginImages={ensemble.comparison.margin_images ?? ensemble.comparison.a_only - ensemble.comparison.b_only}
                    marginPoints={ensemble.comparison.margin_points ?? 0}
                    pValue={ensemble.comparison.p_value}
                    discordant={ensemble.comparison.discordant}
                    n={n}
                    t={t}
                    subject={t('ensemble vs meilleur modèle seul', 'ensemble vs best single model')}
                  />
                )}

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
                            : t('différence non significative', 'difference not significant')}
                          .{' '}
                          {t(
                            `L’ensemble corrige ${ensemble.comparison.a_only} images et en casse ${ensemble.comparison.b_only}.`,
                            `The ensemble fixes ${ensemble.comparison.a_only} images and breaks ${ensemble.comparison.b_only}.`
                          )}
                        </p>
                      </Alert>
                    )}

                    {headToHeadChart && (
                      <div className="rounded-lg border bg-muted/10 p-4">
                        <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          {t('Exactitude CV par pli : ensemble vs meilleur modèle seul', 'CV accuracy per fold: ensemble vs best single model')}
                        </p>
                        <ChartBox config={headToHeadChart} height={232} />
                      </div>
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
        </TabsContent>

        {/* ================================ INSIGHTS ================================ */}
        <TabsContent value="insights" className="mt-0 space-y-4">
          <Card
            title={t('Désaccords entre modèles', 'Disagreement between models')}
            subtitle={t(
              'Pourcentage d’images OOF où deux modèles prédisent des classes différentes. Les paires qui se complètent sont de bons candidats pour un ensemble.',
              'Percentage of OOF images where two models predict different classes. Complementary pairs make good ensemble candidates.'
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
                <div>
                  <p className="mb-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                    {t('Les 5 paires les plus en désaccord', 'Top 5 most disagreeing pairs')}
                  </p>
                  <ul className="space-y-2">
                    {topDisagreements.map((item) => (
                      <li key={`${item.a}-${item.b}`} className="grid grid-cols-[minmax(0,1fr)_110px_44px] items-center gap-3 text-xs sm:grid-cols-[minmax(0,1fr)_180px_48px]">
                        <span className="min-w-0 truncate text-muted-foreground" title={`${item.a} ↔ ${item.b}`}>
                          {shortModel(item.a)} <span className="text-muted-foreground/50">↔</span> {shortModel(item.b)}
                        </span>
                        <span className="h-2 overflow-hidden rounded-full bg-muted">
                          <span
                            className="block h-full rounded-full bg-rose-500/80 transition-[width]"
                            style={{ width: `${(item.value / Math.max(topDisagreements[0]?.value || 1, 1)) * 100}%` }}
                          />
                        </span>
                        <span className="text-right font-medium tabular-nums">{n(item.value, 1)} %</span>
                      </li>
                    ))}
                  </ul>
                </div>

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
              </div>
            )}
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card
              title={t('Images difficiles', 'Hard images')}
              subtitle={t(
                'Nombre de modèles qui se trompent sur chaque image OOF. La dernière barre = les images que presque personne ne trouve.',
                'How many models get each OOF image wrong. The last bar = images almost nobody gets right.'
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
                      'Un grand nombre de modèles qui échouent sur la même image suggère une image ambiguë ou mal étiquetée, pas seulement un modèle faible. Inspectez-les dans la galerie d’erreurs avant de conclure qu’un modèle est mauvais.',
                      'Many models failing on the same image suggests an ambiguous or mislabelled image, not just a weak model. Inspect them in the error gallery before blaming a model.'
                    )}
                  </p>
                </div>
              ) : (
                <Loading />
              )}
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </>
  )
}

function BucketTile({ label, prefix, value, color, note, highlight = false }) {
  return (
    <div
      className={cn(
        'rounded-lg border bg-muted/15 px-3.5 py-3',
        highlight && 'ring-1'
      )}
      style={highlight ? { borderColor: `${color}66`, ['--tw-ring-color']: `${color}44` } : undefined}
    >
      <p className="truncate text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground" title={label}>
        {prefix ? `${prefix} · ` : ''}
        {label}
      </p>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="h-2.5 w-2.5 shrink-0 rounded-[3px]" style={{ background: color }} aria-hidden="true" />
        <span className="text-2xl font-bold tabular-nums tracking-tight">{value}</span>
        <span className="text-[11px] text-muted-foreground">{note ?? ''}</span>
      </div>
    </div>
  )
}

function DiscordantBar({ label, value, max, color, n }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_120px_52px] items-center gap-3 text-xs sm:grid-cols-[minmax(0,1fr)_220px_56px]">
      <span className="min-w-0 truncate font-medium" title={label}>{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-muted">
        <span
          className="block h-full rounded-full transition-[width] duration-300"
          style={{ width: `${max ? (value / max) * 100 : 0}%`, background: color }}
        />
      </span>
      <span className="text-right font-semibold tabular-nums">{n(value, 0)}</span>
    </div>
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
