import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ChevronDown } from 'lucide-react'
import { assetUrl, get } from '../api.js'
import { ChartBox, groupedBarConfig, simpleBarConfig, stackedBarConfig } from '../charts.jsx'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Badge } from '../components/ui/badge.jsx'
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
  ConfusionMatrix,
  EmptyState,
  ErrorBox,
  Loading,
  Segmented,
  TypeBadge,
  TYPE_COLORS
} from '../ui.jsx'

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
          <TableHead className="h-8 text-right">F1</TableHead>
          <TableHead className="h-8 text-right">{t('Images', 'Images')}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const macro = row.class === 'macro'
          return (
            <TableRow key={row.class} className={macro ? 'bg-muted/20 font-medium' : ''}>
              <TableCell className="py-2">
                {macro ? t('Macro', 'Macro') : row.class.replaceAll('_', ' ')}
              </TableCell>
              <TableCell className="py-2 text-right tabular-nums">{n(row.precision, 3)}</TableCell>
              <TableCell className="py-2 text-right tabular-nums">{n(row.recall, 3)}</TableCell>
              <TableCell className="py-2 text-right tabular-nums">{n(row.f1, 3)}</TableCell>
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

export default function ModelDetail() {
  const { t, n } = useI18n()
  const [params, setParams] = useSearchParams()
  const name = params.get('name')

  const [catalogue, setCatalogue] = useState([])
  const [detail, setDetail] = useState(null)
  const [error, setError] = useState(null)
  const [cmMode, setCmMode] = useState('count')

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

  const foldConfig = useMemo(() => {
    if (!detail?.cv?.per_fold?.length) return null
    return simpleBarConfig({
      labels: detail.cv.per_fold.map((_, index) => t(`Pli ${index + 1}`, `Fold ${index + 1}`)),
      values: detail.cv.per_fold,
      colors: detail.cv.per_fold.map(() => '#1f9d6d'),
      yTitle: t('Exactitude (%)', 'Accuracy (%)')
    })
  }, [detail, t])

  const confidenceConfig = useMemo(() => {
    const confidence = detail?.confidence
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
  }, [detail, t])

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

  return (
    <>
      <PageHeader
        title={t('Détail du modèle', 'Model detail')}
        description={t(
          'Matrice de confusion, scores par classe, confiance et exactitude par pli.',
          'Confusion matrix, per-class scores, confidence and per-fold accuracy.'
        )}
        actions={
          <Select
            value={name || ''}
            onValueChange={(value) => setParams({ name: value })}
          >
            <SelectTrigger className="h-9 w-full overflow-hidden text-xs [&>span]:truncate sm:w-[360px]">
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
        }
      />

      <ErrorBox error={error} />

      {!detail && !error && <Loading />}

      {detail && (
        <div className="space-y-4">
          <Card bodyClassName="p-0">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold tracking-tight">{detail.name}</h2>
                  <TypeBadge type={detail.type} />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {t('Validation croisée à 5 plis · graine 42', '5-fold cross-validation · seed 42')}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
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
                label={t('Paramètres', 'Parameters')}
                value={detail.params_m ? `${n(detail.params_m, 1)} M` : '—'}
                hint={t('poids du réseau', 'network weights')}
              />
            </div>
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card
              title={t('Exactitude par pli', 'Accuracy per fold')}
              subtitle={t(
                `Moyenne ${n(detail.cv.mean, 2)} % ± ${n(detail.cv.std, 2)} sur 5 plis.`,
                `Mean ${n(detail.cv.mean, 2)} % ± ${n(detail.cv.std, 2)} over 5 folds.`
              )}
            >
              {foldConfig ? (
                <ChartBox config={foldConfig} height={260} />
              ) : (
                <EmptyState title={t('Plis non disponibles.', 'Folds not available.')} />
              )}
            </Card>

            <Card
              title={t('Confiance du modèle (CV)', 'Model confidence (CV)')}
              subtitle={t(
                'Probabilité maximale, séparée entre bonnes et mauvaises prédictions.',
                'Maximum softmax, split between correct and wrong predictions.'
              )}
            >
              {confidenceConfig ? (
                <>
                  <ChartBox config={confidenceConfig} height={230} />
                  <p className="mt-2 text-[11px] text-muted-foreground">
                    {t('Confiance moyenne', 'Mean confidence')} — {t('correctes', 'correct')} :{' '}
                    <span className="font-medium text-foreground">{n(detail.confidence.mean_right, 3)}</span>
                    {' · '}
                    {t('erreurs', 'wrong')} :{' '}
                    <span className="font-medium text-foreground">{n(detail.confidence.mean_wrong, 3)}</span>
                  </p>
                </>
              ) : (
                <EmptyState title={t('Pas de prédictions CV.', 'No CV predictions.')} />
              )}
            </Card>
          </div>

          <Card
            title={t('Matrices de confusion', 'Confusion matrices')}
            subtitle={t(
              'Lignes = vraie classe, colonnes = classe prédite. La diagonale est correcte.',
              'Rows = true class, columns = predicted class. The diagonal is correct.'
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

          <div className="grid gap-4 xl:grid-cols-2">
            <Card title={t('Scores par classe — CV', 'Per-class scores — CV')} bodyClassName="p-0">
              <ClassTable rows={detail.cv.per_class} title={t('Classe', 'Class')} />
            </Card>
            <Card title={t('Scores par classe — test', 'Per-class scores — test')} bodyClassName="p-0">
              <ClassTable rows={detail.test.per_class} title={t('Classe', 'Class')} />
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
