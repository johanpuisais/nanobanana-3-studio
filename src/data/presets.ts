import type { StudioMode } from '../../shared/types';

export interface ModeDefinition {
  id: StudioMode;
  label: string;
  shortLabel: string;
  tagline: string;
  badge: string;
  accent: string;
}

export const STUDIO_MODES: ModeDefinition[] = [
  {
    id: 'studio',
    label: 'Studio & Multi-Tours',
    shortLabel: 'Studio',
    tagline: 'Génération, édition stateful, jusqu’à 14 références, Grounding Web & Image',
    badge: 'CORE',
    accent: 'text-amber-400',
  },
  {
    id: 'transparent',
    label: 'Fond Transparent Alpha',
    shortLabel: 'Alpha PNG',
    tagline: 'Canal alpha RGBA natif pour stickers, icônes, produits & détourages propres',
    badge: 'RGBA',
    accent: 'text-emerald-400',
  },
  {
    id: 'layers',
    label: 'Décomposition Calques',
    shortLabel: 'Calques',
    tagline: 'Sépare une scène en 3 à 6 calques RGBA (fond inpainté + objets + texte)',
    badge: 'LAYERS',
    accent: 'text-sky-400',
  },
  {
    id: 'svg',
    label: 'SVG Multicouches',
    shortLabel: 'SVG Live',
    tagline: 'task: svg_layering — Vecteurs groupés <g> et textes <text> éditables en direct',
    badge: 'VECTOR',
    accent: 'text-violet-400',
  },
  {
    id: 'mask',
    label: 'Masque Binaire',
    shortLabel: 'Masque',
    tagline: 'Peignez une zone précise (role: mask) — les pixels noirs restent intacts',
    badge: 'MASK',
    accent: 'text-rose-400',
  },
  {
    id: 'upscale',
    label: 'Upscale 2K / 4K / 8K',
    shortLabel: 'Upscale 8K',
    tagline: 'task: upscale — Suréchantillonnage haute fidélité sans altérer le contenu',
    badge: '8K',
    accent: 'text-cyan-400',
  },
  {
    id: 'perception',
    label: 'Perception Dense 3D',
    shortLabel: 'Perception',
    tagline: 'Cartes alignées au pixel : Segmentation, Depth métrique & Surface Normals',
    badge: 'VISION',
    accent: 'text-orange-400',
  },
];

export const MODE_PRESETS: Record<StudioMode, Array<{ title: string; prompt: string }>> = {
  studio: [
    {
      title: 'Affiche éditoriale + Hex + Police',
      prompt:
        'Affiche de design suisse moderne pour un festival d’architecture à Lyon, typographie Helvetica Neue audacieuse indiquant "LYON ARCHI 2026", palette exacte #F4EFE6 crème, #111317 noir mat et #E63946 rouge vermillon, composition géométrique ultra nette.',
    },
    {
      title: 'Infographie ancrée Web',
      prompt:
        'Crée une infographie éditoriale détaillée et parfaitement lisible présentant l’architecture du système solaire avec les distances astronomiques actuelles et un style d’atlas scientifique contemporain.',
    },
    {
      title: 'Packshot studio',
      prompt:
        'Photographie studio macro d’un flacon de parfum en verre ambré posé sur un bloc de travertin brut, caustiques réalistes et réfraction physique précise de la lumière du matin, profondeur de champ douce.',
    },
  ],
  transparent: [
    {
      title: 'Icône 3D isométrique',
      prompt:
        'Une boussole steampunk en laiton poli et verre saphir, silhouette parfaitement nette, zéro contour blanc, zéro halo externe et zéro ombre portée, sur fond transparent.',
    },
    {
      title: 'Sticker mascotte',
      prompt:
        'Un sticker vectoriel moderne d’une petite banane astronaute souriante avec visière dorée réfléchissante, bordure de découpe propre, isolée sur fond transparent.',
    },
    {
      title: 'Détourage objet',
      prompt:
        'Isole uniquement le sujet principal de l’image fournie sur un fond entièrement transparent, en préservant finement les contours, reflets et détails.',
    },
  ],
  layers: [
    {
      title: 'Décomposer scène + texte (4 calques)',
      prompt:
        'Decompose this flat image into separate pixel-registered visual layers: (1) Layer 0: the clean background with all foreground subjects and text completely removed and naturally inpainted, (2) the main foreground subject isolated on a transparent background, (3) secondary decorative graphic elements on a transparent background, and (4) the title typography isolated on a transparent background.',
    },
    {
      title: 'Fond + Sujet principal (2 calques)',
      prompt:
        'Decompose this image into 2 pixel-registered RGBA layers: Layer 0 containing the complete clean background with the foreground subject removed and inpainted, and Layer 1 containing only the foreground subject cleanly isolated on a transparent background.',
    },
    {
      title: 'Générer directement en calques',
      prompt:
        'Create a vibrant coffee shop promo poster for "CAFÉ SOLAIRE" and decompose it into 3 pixel-registered layers: Layer 0 warm sunlit cafe table background, Layer 1 latte art ceramic cup on transparent background, Layer 2 bold cream typography "CAFÉ SOLAIRE" on transparent background.',
    },
  ],
  svg: [
    {
      title: 'Affiche Jazz Paris 2026',
      prompt:
        'A minimalist mid-century modern poster for a jazz festival in Paris, bold geometric saxophone silhouette, warm terracotta #D95D39, deep navy #14213D, and cream #FAF3E0 palette, clean editable title "PARIS JAZZ 2026" and subtitle "12-15 JUIN".',
    },
    {
      title: 'Badge produit SaaS',
      prompt:
        'A sleek modern tech launch badge with geometric prism emblem, crisp gradient accents, and live editable title "NANO BANANA 3" with subtitle "API READY".',
    },
    {
      title: 'Carte de visite studio',
      prompt:
        'Minimalist architectural design studio card layout with clean grid lines, geometric monogram, and editable text blocks for "ATELIER LUMIÈRE", "PARIS · DESIGN", and "hello@atelier.fr".',
    },
  ],
  mask: [
    {
      title: 'Remplacer l’objet masqué',
      prompt:
        'Remplace uniquement le contenu de la zone masquée par une lanterne en laiton vintage allumée, en respectant parfaitement l’éclairage, les ombres et la perspective de la scène environnante.',
    },
    {
      title: 'Supprimer & reconstruire',
      prompt:
        'Supprime proprement l’élément présent dans la zone masquée et reconstruis l’arrière-plan de manière naturelle et cohérente.',
    },
    {
      title: 'Changer matériau / couleur',
      prompt:
        'Transforme uniquement la surface dans la zone masquée en velours bleu nuit #1B2A4A avec des plis et reflets réalistes.',
    },
  ],
  upscale: [
    {
      title: 'Upscale haute fidélité',
      prompt: '',
    },
  ],
  perception: [
    {
      title: 'Segmentation d’instances',
      prompt:
        'Generate a pixel-aligned instance segmentation map of all distinct objects in this image, assigning each object instance a unique flat solid color on a pure black (#000000) background with crisp pixel boundaries.',
    },
    {
      title: 'Profondeur métrique (Depth)',
      prompt:
        'Generate a monocular metric depth estimation map for this image using a smooth perceptually uniform rainbow/turbo colormap representing distance from the camera in meters, pixel-aligned with the input image.',
    },
    {
      title: 'Profondeur à travers le verre',
      prompt:
        'Generate a monocular metric depth estimation map for this image using a smooth colormap representing distance in meters. Measure depth straight through transparent glass surfaces rather than stopping on the glass pane.',
    },
    {
      title: 'Normales de surface 3D',
      prompt:
        'Generate a pixel-aligned camera-space 3D surface normals map for this image, encoding local surface orientation (X, Y, Z) into standard RGB normal-map channels (periwinkle/lavender neutral facing camera).',
    },
  ],
};

export const ASPECT_RATIOS = [
  'auto',
  '1:1',
  '16:9',
  '9:16',
  '4:3',
  '3:4',
  '3:2',
  '2:3',
  '4:5',
  '5:4',
  '21:9',
  '1:4',
  '4:1',
  '1:8',
  '8:1',
] as const;

export const FONT_SUGGESTIONS = [
  'Helvetica Neue',
  'Futura',
  'Playfair Display',
  'Garamond',
  'Space Grotesk',
  'Bodoni',
  'JetBrains Mono',
  'Impact',
];

export const COLOR_SWATCHES = [
  '#F5C542',
  '#E63946',
  '#1D3557',
  '#2A9D8F',
  '#F4EFE6',
  '#111317',
  '#FF6B35',
  '#7C3AED',
];
