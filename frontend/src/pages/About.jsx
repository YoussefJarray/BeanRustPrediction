import { assetUrl } from '../api.js'
import { PageHeader } from '../components/layout/page-header.jsx'
import { Separator } from '../components/ui/separator.jsx'
import { useI18n } from '../i18n.jsx'
import { Card, TypeBadge } from '../ui.jsx'

const STEPS = [
  {
    fr: 'Chaque photo est redimensionnée directement en 224 × 224 (sans conserver les proportions), convertie en RGB, puis normalisée avec les moyennes et écarts-types ImageNet.',
    en: 'Every photo is resized straight to 224 × 224 (no aspect ratio), converted to RGB, then normalised with the ImageNet mean and standard deviation.'
  },
  {
    fr: 'Augmentation ×9 pendant l’entraînement : rotations, flips et variations de couleur/lumière.',
    en: 'Augmentation ×9 during training: rotations, flips and colour/light variations.'
  },
  {
    fr: 'Validation croisée stratifiée à 5 plis, graine 42 : chaque image est prédite une fois par un modèle qui ne l’a pas vue (prédictions « out-of-fold »).',
    en: 'Stratified 5-fold cross-validation, seed 42: every image is predicted once by a model that did not see it (out-of-fold predictions).'
  },
  {
    fr: 'Fine-tuning de chaque backbone, puis hybrides : fusion tardive (vote), stacking, fusion précoce et modèle joint à attention.',
    en: 'Fine-tuning of each backbone, then hybrids: late fusion (voting), stacking, early fusion and a joint attention model.'
  },
  {
    fr: 'La prédiction test d’un modèle est la moyenne des softmax de ses 5 modèles de plis.',
    en: 'A model’s test prediction is the average of the softmax outputs of its 5 fold models.'
  }
]

const DEFINITIONS = [
  {
    term: { fr: 'Exactitude', en: 'Accuracy' },
    def: {
      fr: 'Proportion d’images bien classées.',
      en: 'Share of correctly classified images.'
    }
  },
  {
    term: 'Precision',
    def: {
      fr: 'Parmi les images prédites d’une classe, combien sont vraiment de cette classe.',
      en: 'Of the images predicted as a class, how many really belong to it.'
    }
  },
  {
    term: 'Recall',
    def: {
      fr: 'Parmi les images d’une classe, combien sont retrouvées.',
      en: 'Of the images of a class, how many are found.'
    }
  },
  {
    term: 'F1',
    def: {
      fr: 'Moyenne harmonique de precision et recall.',
      en: 'Harmonic mean of precision and recall.'
    }
  },
  {
    term: 'F1 macro',
    def: {
      fr: 'Moyenne des F1 des 3 classes, sans tenir compte de leur taille.',
      en: 'Mean of the 3 class F1 scores, regardless of class size.'
    }
  },
  {
    term: 'McNemar',
    def: {
      fr: 'Test exact sur les paires discordantes : images où un modèle a raison et l’autre tort. Il ignore les images où les deux sont d’accord.',
      en: 'Exact test on discordant pairs: images where one model is right and the other wrong. It ignores images where both agree.'
    }
  },
  {
    term: { fr: 'Intervalle de Wilson', en: 'Wilson interval' },
    def: {
      fr: 'Intervalle de confiance à 95 % pour une proportion, adapté aux petits échantillons comme 128 images de test.',
      en: '95 % confidence interval for a proportion, suited to small samples such as 128 test images.'
    }
  }
]

const LIMITS = [
  {
    fr: 'Le jeu de test est minuscule : une image = 0,78 point. Un écart de 1 ou 2 images n’est pas une preuve.',
    en: 'The test set is tiny: one image = 0.78 point. A one- or two-image gap is not evidence.'
  },
  {
    fr: 'Le modèle final a été choisi après avoir regardé plusieurs variantes : les scores de test sont donc optimistes.',
    en: 'The final model was chosen after looking at several variants, so the test scores are optimistic.'
  },
  {
    fr: 'Pas de réglage d’hyperparamètres ni de répétition avec d’autres graines : une seule exécution par pli.',
    en: 'No hyperparameter tuning and no repeated runs with other seeds: one run per fold.'
  },
  {
    fr: 'Les modèles ne connaissent que 3 classes et répondront toujours l’une d’elles, même sur une image qui n’est pas une feuille.',
    en: 'The models only know 3 classes and will always answer one of them, even on a picture that is not a leaf.'
  }
]

export default function About({ meta }) {
  const { t } = useI18n()
  const hasAugmentation = Boolean(meta?.assets?.['augmentation_examples.png'])

  return (
    <>
      <PageHeader
        eyebrow={t('04 · Comprendre', '04 · Understand')}
        title={t('Méthode, définitions & limites', 'Method, definitions & limits')}
        description={t(
          'Ce que fait le projet : classification de 3 classes de feuilles de haricot (tache angulaire, rouille, saine) sur 10 503 images augmentées (1 167 uniques × 9), validation croisée 5 plis, 128 images de test. Ce qu’il ne faut pas conclure des chiffres.',
          'What the project does: 3-class bean leaf classification (angular leaf spot, rust, healthy) on 10,503 augmented images (1,167 unique × 9), 5-fold CV, 128 test images. What the numbers do not prove.'
        )}
      />

      <div className="space-y-4">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <Card title={t('Pipeline', 'Pipeline')}>
            <ol className="space-y-3.5">
              {STEPS.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border bg-muted/40 text-[10px] font-medium text-muted-foreground">
                    {index + 1}
                  </span>
                  <p className="text-xs leading-relaxed text-muted-foreground">{t(step.fr, step.en)}</p>
                </li>
              ))}
            </ol>
          </Card>

          <Card title={t('Backbones choisis', 'Chosen backbones')}>
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t(
                  'VGG16-BN est le meilleur CNN, ViT-B/16 le meilleur Transformer et Swin-T le second Transformer. Ces choix viennent de l’exactitude CV, jamais du jeu de test.',
                  'VGG16-BN is the best CNN, ViT-B/16 the best Transformer and Swin-T the second Transformer. These choices come from CV accuracy, never from the test set.'
                )}
              </p>
              <div className="flex flex-wrap gap-1.5">
                <TypeBadge type="CNN" />
                <TypeBadge type="Transformer" />
                <TypeBadge type="Hybrid" />
              </div>
              <Separator />
              <p className="text-xs leading-relaxed text-muted-foreground">
                {t(
                  'Les hybrides à caractéristiques gelées (FeatExtract, Early fusion, Attention fusion) sont entraînés sur des features précalculées : ils sont donc « prédictions seules » et ne peuvent pas tester une nouvelle image dans cette version.',
                  'Frozen-feature hybrids (FeatExtract, Early fusion, Attention fusion) are trained on precomputed features: they are “predictions only” and cannot test a new image in this version.'
                )}
              </p>
            </div>
          </Card>
        </div>

        <Card title={t('Définitions', 'Definitions')}>
          <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-[150px_minmax(0,1fr)]">
            {DEFINITIONS.map((item) => (
              <div key={typeof item.term === 'string' ? item.term : item.term.en} className="contents">
                <dt className="text-xs font-medium">{typeof item.term === 'string' ? item.term : t(item.term.fr, item.term.en)}</dt>
                <dd className="text-xs leading-relaxed text-muted-foreground">{t(item.def.fr, item.def.en)}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title={t('Limites à garder en tête', 'Limits to keep in mind')}>
          <ul className="space-y-2.5">
            {LIMITS.map((limit, index) => (
              <li key={index} className="flex gap-3 text-xs leading-relaxed text-muted-foreground">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-amber-500" />
                {t(limit.fr, limit.en)}
              </li>
            ))}
          </ul>
        </Card>

        {hasAugmentation && (
          <Card
            title={t('Exemples d’augmentation', 'Augmentation examples')}
            subtitle={t('Image pré-rendue par le notebook.', 'Image pre-rendered by the notebook.')}
            bodyClassName="p-0"
          >
            <img
              src={assetUrl('augmentation_examples.png')}
              alt={t('Exemples d’augmentation', 'Augmentation examples')}
              className="w-full"
            />
          </Card>
        )}
      </div>
    </>
  )
}
