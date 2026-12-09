import { useEffect, useMemo, useRef, useState } from 'react'
import {
  CheckCircle2,
  Download,
  FileArchive,
  ImagePlus,
  Loader2,
  UploadCloud,
  X
} from 'lucide-react'
import { get, postForm } from '../api.js'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Badge } from '../components/ui/badge.jsx'
import { Button } from '../components/ui/button.jsx'
import { Checkbox } from '../components/ui/checkbox.jsx'
import { Separator } from '../components/ui/separator.jsx'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../components/ui/table.jsx'
import { useI18n } from '../i18n.jsx'
import {
  Alert,
  CLASS_COLORS,
  Card,
  EmptyState,
  ErrorBox,
  Loading,
  ProbBars,
  shortClass,
  TypeBadge
} from '../ui.jsx'
import { cn } from '../lib/utils.js'

const FALLBACK_DEFAULTS = ['VGG16-BN', 'ViT-B/16', 'Swin-T']

const STATE_LABEL = {
  ready: { fr: 'prêt', en: 'ready' },
  partial: { fr: 'incomplet', en: 'partial' },
  no_weights: { fr: 'absent', en: 'missing' },
  predictions_only: { fr: 'prédictions seules', en: 'predictions only' },
  computed: { fr: 'calculé', en: 'computed' }
}

const STATE_STYLE = {
  ready: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  partial: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  no_weights: 'border-border bg-muted/40 text-muted-foreground',
  predictions_only: 'border-border bg-muted/40 text-muted-foreground',
  computed: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300'
}

function StateBadge({ state }) {
  const { t } = useI18n()
  const label = STATE_LABEL[state]
  return (
    <Badge variant="outline" className={cn('font-normal', STATE_STYLE[state] ?? STATE_STYLE.no_weights)}>
      {label ? t(label.fr, label.en) : state}
    </Badge>
  )
}

export default function Predict({ onWeightsChanged }) {
  const { t, n } = useI18n()
  const inputRef = useRef(null)

  const [status, setStatus] = useState(null)
  const [statusError, setStatusError] = useState(null)
  const [files, setFiles] = useState([])
  const [selected, setSelected] = useState([])
  const [result, setResult] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [dragging, setDragging] = useState(false)

  const applyStatus = (data) => {
    setStatus(data)
    const ready = data.models.filter((row) => row.state === 'ready').map((row) => row.model)
    const joint = data.models.find((row) => row.kind === 'joint')?.model
    const defaults = [...FALLBACK_DEFAULTS, joint].filter((name) => name && ready.includes(name))
    setSelected(defaults.length ? defaults : ready.slice(0, 4))
  }

  useEffect(() => {
    get('/api/weights-status')
      .then(applyStatus)
      .catch(setStatusError)
  }, [])

  const filesRef = useRef(files)
  useEffect(() => {
    filesRef.current = files
  }, [files])
  useEffect(() => {
    return () => filesRef.current.forEach((item) => URL.revokeObjectURL(item.url))
  }, [])

  const addFiles = (fileList) => {
    const accepted = [...fileList].filter(
      (file) => file.type.startsWith('image/') || /\.(jpe?g|png)$/i.test(file.name)
    )
    if (!accepted.length) return
    setResult(null)
    setFiles((current) => [
      ...current,
      ...accepted.map((file) => ({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        url: URL.createObjectURL(file)
      }))
    ])
  }

  const removeFile = (id) => {
    setFiles((current) => {
      const target = current.find((item) => item.id === id)
      if (target) URL.revokeObjectURL(target.url)
      return current.filter((item) => item.id !== id)
    })
    setResult(null)
  }

  useEffect(() => {
    const onPaste = (event) => {
      const items = event.clipboardData?.items
      if (!items) return
      const pasted = []
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile()
          if (file) pasted.push(file)
        }
      }
      if (pasted.length) {
        event.preventDefault()
        addFiles(pasted)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const readyModels = useMemo(
    () => status?.models.filter((row) => row.state === 'ready').map((row) => row.model) ?? [],
    [status]
  )

  const toggleModel = (name) => {
    setSelected((current) =>
      current.includes(name) ? current.filter((item) => item !== name) : [...current, name]
    )
  }

  const run = async () => {
    if (!files.length || !selected.length) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const form = new FormData()
      files.forEach((item) => form.append('files', item.file, item.file.name))
      form.append('models', JSON.stringify(selected))
      form.append('gradcam', 'true')
      const data = await postForm('/api/predict', form)
      setResult(data)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const downloadCsv = () => {
    if (!result) return
    const header = [
      'image',
      'model',
      ...result.classes.map((name) => `p_${name}`),
      'predicted',
      'confidence'
    ]
    const rows = [header]
    result.images.forEach((image, index) => {
      ;[...result.models, ...result.fusions].forEach((entry) => {
        const row = entry.per_image[index]
        rows.push([
          image.filename,
          entry.model,
          ...row.probs,
          result.classes[row.pred],
          row.confidence
        ])
      })
    })
    const csv = rows
      .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(','))
      .join('\r\n')
    const blob = new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'leaf-lab-predictions.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleImported = async () => {
    try {
      const data = await get('/api/weights-status')
      applyStatus(data)
      setStatusError(null)
      setResult(null)
      onWeightsChanged?.()
    } catch (err) {
      setStatusError(err)
    }
  }

  const jointName = status?.models.find((row) => row.kind === 'joint')?.model
  const singleRows =
    status?.models.filter((row) => row.kind === 'single' || row.kind === 'joint') ?? []
  const partialModels = status?.models.filter((row) => row.state === 'partial') ?? []

  return (
    <>
      <PageHeader
        eyebrow={t('03 · Essayer', '03 · Try it out')}
        title={t('Tester vos propres images', 'Test your own images')}
        description={t(
          'Déposez une ou plusieurs photos de feuille. Chaque modèle renvoie une probabilité par classe, moyennée sur ses 5 plis. Modèles entraînés sur 10 503 images augmentées (1 167 uniques × 9).',
          'Drop one or more leaf photos. Each model returns one probability per class, averaged over its 5 folds. Models trained on 10,503 augmented images (1,167 unique × 9).'
        )}
        actions={
          <Badge
            variant="outline"
            className={cn(
              'gap-1.5 font-normal',
              readyModels.length
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            )}
          >
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                readyModels.length ? 'bg-emerald-500' : 'bg-amber-500'
              )}
            />
            {readyModels.length
              ? `${readyModels.length} ${t('modèle(s) prêt(s)', 'model(s) ready')}`
              : t('Aucun poids', 'No weights')}
          </Badge>
        }
      />

      <ErrorBox error={statusError} />
      {!status && !statusError && <Loading />}

      {status && !status.has_any_weights && (
        <div className="space-y-4">
          <Alert
            tone="warn"
            title={t(
              'Aucun poids fine-tuné trouvé — inférence désactivée',
              'No fine-tuned weights found — inference is off'
            )}
          >
            <p>
              {t(
                'Le tableau de bord fonctionne, mais « tester une image » a besoin des 5 plis de chaque modèle.',
                'The dashboard works, but “test an image” needs all 5 folds of a model.'
              )}
            </p>
            <p className="mt-2">
              {t('Dossier attendu :', 'Expected folder:')}{' '}
              <code className="rounded bg-background/60 px-1.5 py-0.5 font-mono text-[11px]">
                {status.weights_dir}
              </code>
            </p>
            <p className="mt-2">
              {t(
                'Le notebook n’a enregistré que les prédictions. Utilisez export_weights_colab.py dans Colab pour réentraîner les plis et exporter les state_dict.',
                'The notebook only saved predictions. Use export_weights_colab.py in Colab to retrain the folds and export the state_dicts.'
              )}
            </p>
          </Alert>

          <WeightsPanel status={status} singleRows={singleRows} onImported={handleImported} />
        </div>
      )}

      {status && status.has_any_weights && (
        <div className="space-y-4">
          {partialModels.length > 0 && (
            <Alert tone="warn" title={t('Poids partiels détectés', 'Partial weights detected')}>
              {t(
                'Un modèle avec moins de 5 plis est désactivé : la prédiction doit être la moyenne des 5 plis.',
                'A model with fewer than 5 folds is disabled: the prediction must average all 5 folds.'
              )}
            </Alert>
          )}

          <ol className="grid gap-2 sm:grid-cols-3" aria-label={t('Étapes', 'Steps')}>
            {[
              {
                step: 1,
                fr: 'Ajoutez vos images',
                en: 'Add your images',
                done: files.length > 0
              },
              {
                step: 2,
                fr: 'Choisissez les modèles',
                en: 'Pick the models',
                done: selected.length > 0
              },
              {
                step: 3,
                fr: 'Lisez les probabilités',
                en: 'Read the probabilities',
                done: Boolean(result)
              }
            ].map((item) => (
              <li
                key={item.step}
                className={cn(
                  'flex items-center gap-2.5 rounded-lg border bg-card px-3.5 py-2.5 shadow-sm',
                  item.done && 'border-emerald-500/35 bg-emerald-500/[0.05]'
                )}
              >
                <span
                  className={cn(
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold',
                    item.done
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-muted/60 text-muted-foreground'
                  )}
                >
                  {item.done ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : item.step}
                </span>
                <span className="truncate text-xs font-medium">{t(item.fr, item.en)}</span>
              </li>
            ))}
          </ol>

          <Card
            title={t('1 · Images à tester', '1 · Images to test')}
            subtitle={t(
              'Glissez-déposez, collez (Ctrl+V) ou cliquez pour choisir des fichiers JPG/PNG.',
              'Drag and drop, paste (Ctrl+V) or click to pick JPG/PNG files.'
            )}
            actions={
              files.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    files.forEach((item) => URL.revokeObjectURL(item.url))
                    setFiles([])
                    setResult(null)
                  }}
                >
                  {t('Tout retirer', 'Clear all')}
                </Button>
              )
            }
          >
            <div
              className={cn(
                'flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-6 py-8 text-center transition-colors',
                dragging
                  ? 'border-primary bg-primary/5'
                  : 'hover:border-primary/40 hover:bg-muted/30'
              )}
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault()
                setDragging(false)
                addFiles(event.dataTransfer.files)
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click()
              }}
            >
              <ImagePlus className="mb-2 h-6 w-6 text-muted-foreground/70" />
              <p className="text-sm font-medium">{t('Déposer des images ici', 'Drop images here')}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {t(
                  'ou cliquer pour parcourir · ou coller avec Ctrl+V',
                  'or click to browse · or paste with Ctrl+V'
                )}
              </p>
              <input
                ref={inputRef}
                type="file"
                accept="image/jpeg,image/png"
                multiple
                hidden
                onChange={(event) => {
                  addFiles(event.target.files)
                  event.target.value = ''
                }}
              />
            </div>

            {files.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
                {files.map((item) => (
                  <div
                    key={item.id}
                    className="group relative aspect-square overflow-hidden rounded-md border bg-muted/30"
                  >
                    <img
                      src={item.url}
                      alt={item.file.name}
                      title={item.file.name}
                      className="h-full w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeFile(item.id)}
                      aria-label={t('Retirer', 'Remove')}
                      className="absolute right-1 top-1 rounded-full bg-background/90 p-0.5 text-muted-foreground opacity-0 shadow-sm transition-opacity hover:text-foreground group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            title={t('2 · Modèles', '2 · Models')}
            subtitle={t(
              'Seuls les modèles dont les 5 plis sont présents peuvent tourner.',
              'Only models with all 5 fold weights can run.'
            )}
            actions={
              <div className="flex items-center gap-1.5">
                <Button variant="outline" size="sm" onClick={() => setSelected(readyModels)}>
                  {t('Tout', 'All')}
                </Button>
                <Button variant="outline" size="sm" onClick={() => setSelected([])}>
                  {t('Rien', 'None')}
                </Button>
              </div>
            }
          >
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {singleRows.map((row) => {
                const enabled = row.state === 'ready'
                const checked = selected.includes(row.model)
                return (
                  <div
                    key={row.model}
                    role="checkbox"
                    aria-checked={checked}
                    aria-disabled={!enabled}
                    tabIndex={enabled ? 0 : -1}
                    onClick={() => enabled && toggleModel(row.model)}
                    onKeyDown={(event) => {
                      if (enabled && (event.key === 'Enter' || event.key === ' ')) {
                        event.preventDefault()
                        toggleModel(row.model)
                      }
                    }}
                    className={cn(
                      'flex items-start gap-2.5 rounded-md border px-2.5 py-2 transition-colors',
                      enabled ? 'cursor-pointer hover:bg-muted/40' : 'cursor-not-allowed opacity-45',
                      checked && enabled && 'border-primary/40 bg-primary/[0.04]'
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={!enabled}
                      onClick={(event) => event.stopPropagation()}
                      onCheckedChange={() => toggleModel(row.model)}
                      className="mt-0.5"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-xs font-medium" title={row.model}>{row.model}</p>
                        {row.kind === 'joint' && (
                          <Badge variant="soft" className="shrink-0 px-1 py-0 text-[9px] uppercase">
                            {t('joint', 'joint')}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                        {enabled
                          ? t('5/5 plis prêts', '5/5 folds ready')
                          : row.reason || t('Poids manquants', 'Weights missing')}
                      </p>
                    </div>
                  </div>
                )
              })}
            </div>
            <p className="mt-3 text-[11px] text-muted-foreground">
              {t(
                'Les fusions tardives sont calculées automatiquement à partir des modèles exécutés.',
                'Late fusions are computed automatically from the models that run.'
              )}
            </p>
          </Card>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              disabled={!files.length || !selected.length || busy}
              onClick={run}
              className="min-w-[180px]"
            >
              {busy ? <Loader2 className="animate-spin" /> : null}
              {busy
                ? t('Prédiction…', 'Predicting…')
                : t('Lancer la prédiction', 'Run prediction')}
            </Button>
            {busy && (
              <span className="text-xs text-muted-foreground">
                {t('Chargement des poids et calcul…', 'Loading weights and running…')}
              </span>
            )}
            {!files.length && (
              <span className="text-xs text-muted-foreground">
                {t('Ajoutez au moins une image.', 'Add at least one image.')}
              </span>
            )}
          </div>

          <ErrorBox error={error} />

          {result && (
            <div className="space-y-4">
              {result.errors?.length > 0 && (
                <Alert tone="warn" title={t('Certains modèles n’ont pas tourné', 'Some models did not run')}>
                  <ul className="mt-1 list-disc space-y-1 pl-4">
                    {result.errors.map((item) => (
                      <li key={item.model} className="text-xs">
                        <span className="font-medium">{item.model}</span> — {item.error}
                      </li>
                    ))}
                  </ul>
                </Alert>
              )}

              {result.images.map((image, index) => {
                const flags = result.per_image[index]
                return (
                  <Card
                    key={`${image.filename}-${index}`}
                    title={image.filename}
                    actions={
                      <Badge
                        variant="outline"
                        className={cn(
                          'gap-1.5 font-normal',
                          flags.disagreement
                            ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        )}
                      >
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full',
                            flags.disagreement ? 'bg-amber-500' : 'bg-emerald-500'
                          )}
                        />
                        {flags.disagreement
                          ? t('Les modèles ne sont pas d’accord', 'Models disagree')
                          : t('Les modèles sont d’accord', 'Models agree')}
                      </Badge>
                    }
                  >
                    <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] lg:items-start">
                      <img
                        src={files[index]?.url}
                        alt={image.filename}
                        className="max-h-[300px] w-full rounded-md border bg-muted/20 object-contain"
                      />
                      <div className="space-y-3">
                        {flags.uncertain && (
                          <Alert
                            tone="warn"
                            title={t('Incertain — à vérifier manuellement', 'Uncertain — check manually')}
                          >
                            {t(
                              'Au moins un modèle a une confiance inférieure à 70 % ou les modèles ne prédisent pas la même classe.',
                              'At least one model is below 70 % confidence or the models do not predict the same class.'
                            )}
                          </Alert>
                        )}
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {t(
                            'Les modèles ne connaissent que ces 3 classes : ils répondront toujours l’une d’elles, même pour une image qui n’est pas une feuille.',
                            'The models only know these 3 classes: they will always answer one of them, even for a picture that is not a leaf.'
                          )}
                        </p>
                      </div>
                    </div>

                    <Separator className="my-4" />

                    <div className="space-y-2">
                      {result.models.map((entry) => (
                        <ModelResult
                          key={entry.model}
                          name={entry.model}
                          row={entry.per_image[index]}
                          classes={result.classes}
                          attentionLabels={result.attention_labels}
                          n={n}
                          t={t}
                        />
                      ))}
                      {result.fusions.map((entry) => (
                        <ModelResult
                          key={entry.model}
                          name={`${entry.model} · ${t('fusion des modèles exécutés', 'fusion of executed models')}`}
                          row={entry.per_image[index]}
                          classes={result.classes}
                          n={n}
                          t={t}
                          fusion
                        />
                      ))}
                    </div>
                  </Card>
                )
              })}

              <div className="flex justify-end">
                <Button variant="outline" size="sm" onClick={downloadCsv}>
                  <Download />
                  {t('Télécharger les prédictions (CSV)', 'Download predictions (CSV)')}
                </Button>
              </div>
            </div>
          )}

          {!files.length && !result && (
            <EmptyState title={t('Aucune image sélectionnée.', 'No image selected.')}>
              {t('Ajoutez une photo pour lancer la prédiction.', 'Add a photo to run the prediction.')}
            </EmptyState>
          )}

          {jointName && (
            <p className="text-[11px] text-muted-foreground">
              {t(
                'Le modèle joint affiche aussi le poids d’attention de chaque backbone pour l’image.',
                'The joint model also shows each backbone’s attention weight for the image.'
              )}
            </p>
          )}

          <details className="group overflow-hidden rounded-lg border bg-card shadow-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3.5 text-[13px] font-semibold [&::-webkit-details-marker]:hidden sm:px-5">
              {t('Gérer les poids d’inférence', 'Manage inference weights')}
              <span className="text-[11px] font-normal text-muted-foreground">
                {t('Importer · état des plis', 'Import · fold status')}
              </span>
            </summary>
            <div className="border-t bg-muted/10">
              <WeightsPanel
                status={status}
                singleRows={singleRows}
                onImported={handleImported}
                embedded
              />
            </div>
          </details>
        </div>
      )}
    </>
  )
}

function WeightsPanel({ status, singleRows, onImported, embedded = false }) {
  const { t } = useI18n()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const submit = async () => {
    if (!file) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      const form = new FormData()
      form.append('file', file, file.name)
      const data = await postForm('/api/weights/import', form)
      setResult(data)
      setFile(null)
      if (inputRef.current) inputRef.current.value = ''
      await onImported()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const body = (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div
          className={cn(
            'flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed px-4 py-6 text-center transition-colors',
            dragging ? 'border-primary bg-primary/5' : 'hover:border-primary/40 hover:bg-muted/30'
          )}
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            const dropped = event.dataTransfer.files?.[0]
            if (dropped) setFile(dropped)
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') inputRef.current?.click()
          }}
        >
          <UploadCloud className="mb-2 h-5 w-5 text-muted-foreground/70" />
          <p className="max-w-full truncate text-xs font-medium" title={file?.name}>
            {file ? file.name : t('Déposer un ZIP ou un fichier .pt', 'Drop a ZIP or a .pt file')}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {file
              ? `${(file.size / 1e6).toFixed(1)} MB`
              : t('ou cliquer pour parcourir', 'or click to browse')}
          </p>
          <input
            ref={inputRef}
            type="file"
            accept=".zip,.pt"
            hidden
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
              setResult(null)
              setError(null)
            }}
          />
        </div>

        <div className="space-y-2 text-xs leading-relaxed text-muted-foreground">
          <p>
            {t(
              'Exportez les plis depuis Colab avec',
              'Export the folds from Colab with'
            )}{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
              export_weights_colab.py
            </code>
            {t(
              ', puis importez le ZIP ici ou copiez les fichiers dans le dossier des poids.',
              ', then import the ZIP here or copy the files into the weights folder.'
            )}
          </p>
          <div className="rounded-md border bg-background/50 p-2.5 font-mono text-[10px] leading-relaxed text-muted-foreground">
            VGG16-BN_fold0.pt … _fold4.pt
            <br />
            JOINT_VGG16-BN_ViT-B_16_fold0.pt …
          </div>
          <p className="text-[11px]">
            {t(
              'ZIP ou fichier unique, 4 Go maximum. Les fichiers déjà présents sont remplacés.',
              'ZIP or single file, 4 GB maximum. Existing files are replaced.'
            )}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={submit} disabled={!file || busy}>
          {busy ? <Loader2 className="animate-spin" /> : <FileArchive />}
          {busy ? t('Import…', 'Importing…') : t('Importer les poids', 'Import weights')}
        </Button>
        {file && !busy && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFile(null)
              setResult(null)
              setError(null)
              if (inputRef.current) inputRef.current.value = ''
            }}
          >
            {t('Annuler', 'Cancel')}
          </Button>
        )}
      </div>

      <ErrorBox error={error} />

      {result && (
        <Alert tone="good" title={t('Poids importés', 'Weights imported')}>
          <p className="text-xs">
            {result.saved.length} {t('fichier(s) enregistré(s).', 'file(s) saved.')}{' '}
            {result.ready?.length
              ? `${result.ready.length} ${t('modèle(s) prêt(s) pour l’inférence.', 'model(s) ready for inference.')}`
              : ''}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {result.saved.slice(0, 6).map((name) => (
              <code key={name} className="rounded bg-background/60 px-1.5 py-0.5 font-mono text-[10px]">
                {name}
              </code>
            ))}
            {result.saved.length > 6 && (
              <span className="text-[10px] text-muted-foreground">+{result.saved.length - 6}</span>
            )}
          </div>
        </Alert>
      )}

      <div className="flex items-start gap-2 rounded-md border bg-background/50 px-3 py-2 text-[11px] text-muted-foreground">
        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
        <span>
          {t(
            'Les poids sont chargés à la demande, un pli à la fois : l’import n’immobilise pas le serveur.',
            'Weights are loaded on demand, one fold at a time: importing does not block the server.'
          )}
        </span>
      </div>

      {!embedded && (
        <>
          <Separator />
          <WeightTable rows={singleRows} weightsDir={status.weights_dir} />
        </>
      )}
    </div>
  )

  if (embedded) {
    return <div className="p-4 sm:p-5">{body}</div>
  }

  return (
    <Card
      title={t('Importer des poids', 'Import weights')}
      subtitle={t(
        'Le notebook n’a enregistré que les prédictions. Importez les state_dict exportés pour activer l’inférence.',
        'The notebook only saved predictions. Import the exported state_dicts to enable inference.'
      )}
    >
      {body}
    </Card>
  )
}

function WeightTable({ rows, weightsDir }) {
  const { t } = useI18n()
  if (!rows?.length) return null
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {t('État des poids par modèle', 'Weights status per model')}
        </p>
        <code className="max-w-full truncate font-mono text-[10px] text-muted-foreground" title={weightsDir}>
          {weightsDir}
        </code>
      </div>
      <div className="overflow-hidden rounded-md border">
        <Table className="min-w-[620px]">
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead className="h-8">{t('Modèle', 'Model')}</TableHead>
              <TableHead className="h-8">Type</TableHead>
              <TableHead className="h-8">{t('État', 'State')}</TableHead>
              <TableHead className="h-8 text-right">{t('Plis', 'Folds')}</TableHead>
              <TableHead className="h-8">{t('Fichier attendu', 'Expected file')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.model}>
                <TableCell className="py-2 text-xs font-medium">{row.model}</TableCell>
                <TableCell className="py-2">
                  <TypeBadge type={row.type} />
                </TableCell>
                <TableCell className="py-2">
                  <StateBadge state={row.state} />
                </TableCell>
                <TableCell className="py-2 text-right text-xs tabular-nums text-muted-foreground">
                  {row.folds_required ? `${row.folds_present}/${row.folds_required}` : '—'}
                </TableCell>
                <TableCell className="py-2 font-mono text-[10px] text-muted-foreground">
                  {row.key ? `${row.key}_fold0.pt …` : row.reason}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}

function ModelResult({ name, row, classes, attentionLabels, n, t, fusion = false }) {
  const predicted = classes[row.pred]
  const color = CLASS_COLORS[row.pred % CLASS_COLORS.length]
  return (
    <div className="overflow-hidden rounded-md border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b bg-muted/20 px-3 py-2">
        <span className="min-w-0 truncate text-xs font-medium" title={name}>
          {name}
        </span>
        {fusion && (
          <Badge variant="soft" className="px-1.5 py-0 text-[9px] uppercase tracking-wide">
            {t('hybride', 'hybrid')}
          </Badge>
        )}
        <span className="ml-auto inline-flex items-center gap-1.5 text-[11px]">
          <span className="h-2 w-2 rounded-full" style={{ background: color }} />
          <span className="font-medium">{shortClass(predicted)}</span>
          <span className="text-muted-foreground tabular-nums">
            {(row.confidence * 100).toFixed(1)} %
          </span>
        </span>
      </div>
      <div className="px-3 py-2.5">
        <ProbBars probs={row.probs} classes={classes} highlight={row.pred} />
        {row.attention && attentionLabels && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t pt-2 text-[11px] text-muted-foreground">
            <span>{t('Attention', 'Attention')}</span>
            {attentionLabels.map((label, index) => (
              <span key={label}>
                {label}{' '}
                <span className="font-medium text-foreground tabular-nums">
                  {n(row.attention[index], 2)}
                </span>
              </span>
            ))}
          </div>
        )}
        {row.gradcam && (
          <div className="mt-2 flex items-start gap-2.5 border-t pt-2">
            <img
              src={row.gradcam}
              alt={`Grad-CAM ${name}`}
              className="h-20 w-20 shrink-0 rounded border object-cover"
            />
            <p className="text-[10px] leading-relaxed text-muted-foreground">
              {t(
                'Grad-CAM (VGG16-BN) : zones qui pèsent dans la décision.',
                'Grad-CAM (VGG16-BN): areas that drive the decision.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
