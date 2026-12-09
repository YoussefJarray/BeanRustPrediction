import { useEffect, useState } from 'react'
import { ImageOff } from 'lucide-react'
import { assetUrl, get } from '../api.js'
import { PageHeader } from '../components/layout/page-header.jsx'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '../components/ui/select.jsx'
import { useI18n } from '../i18n.jsx'
import {
  Alert,
  Card,
  EmptyState,
  ErrorBox,
  Loading,
  shortClass,
  StatTile
} from '../ui.jsx'

export default function ErrorsPage({ meta }) {
  const { t, n } = useI18n()
  const [models, setModels] = useState([])
  const [model, setModel] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)

  const configured = Boolean(meta?.test_dir_ok)

  useEffect(() => {
    if (!configured) return
    get('/api/models')
      .then((list) => {
        setModels(list.models)
        setModel((current) => current || list.best_cv || list.models[0]?.name || '')
      })
      .catch(setError)
  }, [configured])

  useEffect(() => {
    if (!configured || !model) return
    setData(null)
    setError(null)
    get(`/api/errors?model=${encodeURIComponent(model)}`)
      .then(setData)
      .catch(setError)
  }, [configured, model])

  return (
    <>
      <PageHeader
        eyebrow={t('03 · Essayer', '03 · Try it out')}
        title={t('Galerie des erreurs', 'Error gallery')}
        description={t(
          'Les images de test ratées par un modèle, avec la vraie classe, la prédiction et le nombre d’autres modèles qui échouent aussi. Jeu de test : 128 images.',
          'Test images a model gets wrong, with the true class, the prediction and how many other models fail too. Test set: 128 images.'
        )}
        actions={
          configured && models.length > 0 ? (
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger className="h-9 w-full text-xs sm:w-[360px]">
                <SelectValue placeholder={t('Choisir un modèle…', 'Choose a model…')} />
              </SelectTrigger>
              <SelectContent className="max-h-[340px] w-[min(92vw,420px)]">
                {models.map((item) => (
                  <SelectItem key={item.name} value={item.name} className="text-xs">
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        }
      />

      {!configured && (
        <div className="space-y-4">
          <Alert tone="info" title={t('TEST_DIR n’est pas configuré', 'TEST_DIR is not configured')}>
            <p>
              {t(
                'Pour afficher la galerie, ajoutez TEST_DIR dans .env : le dossier test/ du jeu de données, avec un sous-dossier par classe.',
                'To show the gallery, add TEST_DIR to .env: the dataset test/ folder, with one sub-folder per class.'
              )}
            </p>
            <p className="mt-1.5 text-xs">
              {t(
                'Sans ce dossier, l’application ne sait pas à quel fichier correspond chaque indice de test.',
                'Without that folder, the app cannot map each test index to a file.'
              )}
            </p>
            <pre className="mt-2 overflow-x-auto rounded-md border bg-background/60 px-2.5 py-1.5 text-[11px]">
              <code>{'TEST_DIR=D:/data/bean/test'}</code>
            </pre>
          </Alert>

          {meta?.assets?.['failed_guesses.png'] ? (
            <Card
              title={t('Figure d’erreurs du notebook', 'Notebook error figure')}
              subtitle={t('Image pré-rendue, affichée telle quelle.', 'Pre-rendered image, shown as-is.')}
              bodyClassName="p-0"
            >
              <img
                src={assetUrl('failed_guesses.png')}
                alt={t('Exemples d’erreurs', 'Failed guesses')}
                className="w-full"
              />
            </Card>
          ) : (
            <EmptyState icon={ImageOff} title={t('Aucune figure disponible.', 'No figure available.')} />
          )}
        </div>
      )}

      <ErrorBox error={error} />

      {configured && !data && !error && <Loading />}

      {configured && data && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <StatTile label={t('Erreurs', 'Errors')} value={data.errors} hint={t('images mal classées', 'misclassified images')} />
            <StatTile label={t('Images de test', 'Test images')} value={data.total_test} hint={t('jeu de test', 'test set')} />
            <StatTile
              label={t('Poids d’une image', 'Weight of one image')}
              value={data.total_test ? `${n(100 / data.total_test, 2)} pt` : '—'}
              hint={t('sur l’exactitude test', 'of test accuracy')}
            />
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'Une seule image vaut environ 0,78 point : ces erreurs sont surtout utiles pour comprendre les cas difficiles.',
              'One image is worth about 0.78 point: these errors are mainly useful to understand hard cases.'
            )}
          </p>

          {data.items.length === 0 && (
            <EmptyState
              icon={ImageOff}
              title={t('Aucune erreur pour ce modèle.', 'No error for this model.')}
            />
          )}

          {data.items.length > 0 && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {data.items.map((item) => (
                <figure
                  className="overflow-hidden rounded-lg border bg-card shadow-sm"
                  key={item.index}
                >
                  <div className="aspect-[4/3] overflow-hidden bg-muted/30">
                    <img
                      src={item.url}
                      alt={t('Image de test', 'Test image')}
                      loading="lazy"
                      className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                    />
                  </div>
                  <figcaption className="space-y-1 border-t px-3 py-2.5 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span className="text-muted-foreground">{t('Vrai', 'True')}</span>
                      <span className="font-medium">{shortClass(item.true)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
                        <span className="text-muted-foreground">{t('Prédit', 'Predicted')}</span>
                        <span className="font-medium">{shortClass(item.predicted)}</span>
                      </span>
                      <span className="font-medium tabular-nums">{n(item.confidence * 100, 1)} %</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      {t('Échouent aussi', 'Also fails')} : {item.others_wrong} {t('autres modèles', 'other models')}
                    </p>
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          <p className="text-[11px] text-muted-foreground">
            {t(
              'L’ordre des fichiers suit le notebook : classes triées, puis noms de fichiers triés, en gardant .jpg/.jpeg/.png.',
              'File order follows the notebook: classes sorted, then file names sorted, keeping .jpg/.jpeg/.png.'
            )}
          </p>
        </div>
      )}
    </>
  )
}
