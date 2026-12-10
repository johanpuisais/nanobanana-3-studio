# Changelog

Toutes les modifications notables de **Nano Banana 3 Studio** sont consignées dans ce fichier.

## [1.3.2] - 2026-12-11

### Corrections critiques (Windows)
- **Correction de `start.bat` et `update.bat` sur les nouvelles installations Windows** :
  - Résolution systématique du **chemin complet** vers `node.exe` et `npm.cmd` (`where node.exe` / `where npm.cmd`) : corrige l'erreur `Cannot find module '<projet>\node_modules\npm\bin\npm-cli.js'` causée par `call "npm"` (qui corrompait `%~dp0` dans `npm.cmd` sur tout PC utilisant Node.js système sans `runtime\`).
  - Remplacement des blocs `if (...)` imbriqués par des labels plats (`goto`) pour éliminer les bugs d'expansion retardée (`%NPM_CMD%` / `%PATH%` contenant `Program Files (x86)`).
  - Passage sécurisé du dossier cible via variable d'environnement `$env:NB3_RUNTIME` lors du téléchargement portable PowerShell, utilisation de `pushd "%~dp0"` (compatible espaces, parenthèses, apostrophes et chemins réseau UNC) et échappement propre des chemins affichés.

---

## [1.3.1] - 2026-12-10

### Ajouts & améliorations
- **Rechargement complet d'un projet au clic dans la Galerie** :
  - Cliquer sur n'importe quelle vignette de la galerie bascule automatiquement sur l'onglet du mode correspondant (`Studio`, `Alpha PNG`, `Calques`, `SVG Live`, `Masque`, `Upscale 8K`, `Perception`) et restaure le prompt, `system_instruction`, la résolution / dimensions personnalisées, le ratio, l'arrière-plan, le format MIME, `thinking_level`, les résumés Thinking, le Seed, les options Google Web/Image Search ainsi que les images sources/de référence (et le masque le cas échéant).
  - Sauvegarde désormais **toutes les images de référence d'entrée** (`source.*`, `source_2.*`, …) dans `outputs/` tout en restant 100 % rétrocompatible avec l'historique existant.
- **Favicon SVG assorti au logo** : ajout de [`public/favicon.svg`](./public/favicon.svg) relié dans [`index.html`](./index.html), reprenant le carré arrondi ambre-orange et la banane du logo Studio.
- **Confirmation visuelle & fiabilisation du renommage de projets** : utilisation de `savedFolder || id` pour `PATCH /api/history/:id`, icône verte `✓` de confirmation lors de la sauvegarde dans `metadata.json`, et affichage explicite d'une erreur si le serveur n'a pas encore été redémarré.

---

## [1.3.0] - 2026-12-10

### Ajouts de fonctionnalités
- **Export `.PSD` multicouche non fusionné (compatible Adobe Photoshop & Affinity Photo)** :
  - Nouveau module [`src/utils/psdExport.ts`](./src/utils/psdExport.ts) basé sur `ag-psd` (chargé à la demande par `import()` dynamique pour ne pas alourdir le démarrage).
  - Conserve chaque calque séparément (non fusionné) avec son nom, canal alpha RGBA, ordre Z, visibilité (y compris calques masqués), verrouillage de position, **opacité (`0–100 %`)**, **les 16 modes de fusion**, position/transformations avec recadrage automatique des marges transparentes (`trimImageData: true`), ainsi qu'un aperçu composite et une miniature embarquée.
- **Nommage éditable des projets (exports & sauvegarde)** :
  - Champ de nom de projet éditable directement dans la barre de résultat (et en mode Plein écran de l'éditeur de calques), persisté dans `metadata.json` via `PATCH /api/history/:id` et affiché en titre dans la **Galerie**.
  - Réutilisé automatiquement pour nommer tous les exports (`.png`, `.psd`, calques séparés, `.svg`, images Studio/Upscale/Masque) ainsi que les composites enregistrés via `POST /api/save-composite`.
- **Mise à jour sécurisée 1-clic sans perte de travaux** :
  - Ajout des scripts **`update.bat`** (Windows) et **`update.command`** (macOS/Linux) effectuant `git pull --ff-only`, `npm install` et `npm run build` tout en préservant `outputs/`, `.env` et `runtime/`.
  - Ajout d'une section dédiée dans `README.md` couvrant les mises à jour via Git et via archives ZIP de Release.

### Améliorations UX
- **Barre d'outils de l'Éditeur de calques sur une seule ligne** :
  - Regroupement des exports dans un menu déroulant unique **`Exporter ▾`** (*Exporter PNG*, *Exporter .PSD (non fusionné)*, *Tous les calques PNG*) avec aperçu en direct du nom de fichier.
  - Libellés compacts (`Édition · Aperçu · Grille`) et boutons-icônes (Aimant, Réinitialiser, Plein écran) éliminant le passage sur deux lignes.
- Actualisation des captures (`editeur-calques.png` et `editeur-calques-plein-ecran.png`) et de [`docs/EDITEUR_CALQUES.md`](./docs/EDITEUR_CALQUES.md).

---

## [1.2.0] - 2026-12-10

### Ajouts de fonctionnalités
- **Bouton Magnétisme (*Snapping*) & lignes guides** dans l'éditeur de calques (`LayerCompositor`) :
  - Aimantation automatique sur les bords et centres H/V du canvas ainsi que sur les bords et centres des autres calques visibles (en tenant compte de la rotation et de l'échelle), avec **lignes guides cyan** en temps réel.
  - Aimantation angulaire douce (`±4°`) sur `0°`, `±45°`, `±90°`, `±135°`, `180°` lors de la rotation et retour aimanté à `100 %` lors du redimensionnement.
  - Maintien de la touche `Alt` pour désactiver temporairement le magnétisme pendant un geste.
- **Transparence & 16 Modes de fusion (*Blend Modes*)** :
  - Sélecteur de mode de fusion (`Normal`, `Produit`, `Superposition`, `Incrustation`, `Obscurcir`, `Éclaircir`, `Dodge`, `Burn`, `Lumière tamisée`, `Lumière crue`, `Différence`, `Exclusion`, `Teinte`, `Saturation`, `Couleur`, `Luminosité`) et curseur d'opacité accessibles directement dans l'inspecteur du calque sélectionné (y compris sur les calques verrouillés en position), avec badge du mode actif dans la pile de calques.
  - Rendu **1:1 garanti** entre l'aperçu (`mix-blend-mode` + conteneur `isolate` sans fuite sur le damier UI) et l'export PNG / sauvegarde galerie (`ctx.globalCompositeOperation`).
- **Mode Plein écran de l'éditeur de calques** :
  - Bouton **Plein écran** (et raccourci `Échap` pour quitter) ouvrant l'éditeur sur 100 % du viewport avec un canvas agrandi (`calc(100vh - 155px)`), le sélecteur d'arrière-plan (damier sombre/clair, noir, blanc) dans la barre supérieure et la pile de calques dédiée sur le côté.
- **Documentation dédiée & nouvelles captures** :
  - Ajout du guide complet [`docs/EDITEUR_CALQUES.md`](./docs/EDITEUR_CALQUES.md) (modes, transformations, magnétisme, tableau des 16 modes de fusion, plein écran, export et raccourcis clavier).
  - Ajout de la capture plein écran [`docs/screenshots/editeur-calques-plein-ecran.png`](./docs/screenshots/editeur-calques-plein-ecran.png) et actualisation de `editeur-calques.png` et `README.md`.

---

## [1.1.0] - 2026-12-10

### Ajouts de fonctionnalités
- **Éditeur interactif de calques (`LayerCompositor`)** :
  - Détection automatique de la boîte englobante des pixels opaques (alpha) et sélection directe par clic sur l'objet.
  - Transformations interactives sur le canvas : **déplacer** (glisser-déposer + flèches clavier `1 px` / `Maj+Flèches` `10 px`), **redimensionner** (4 poignées d'angle + curseur Échelle `10%–300%`), **pivoter** (poignée de rotation + crans `15°` avec `Maj`, curseur `-180°/+180°`, raccourcis `±90°`), **Miroir H / V**, **verrouillage** par calque (`Calque 0` verrouillé par défaut) et **réinitialisation** (par calque ou globale).
  - **Export PNG pleine résolution** (alignement 1:1 avec l'aperçu) et **enregistrement direct dans `outputs/` & la Galerie** via le nouvel endpoint `POST /api/save-composite`.
  - Nouvel onglet **Aperçu propre** (sans poignées) en complément de **Édition** et **Calques séparés**.
- **Mode d'exécution asynchrone anti-timeout (`background: true`)** :
  - Utilise `background: true` + polling `ai.interactions.get(id)` (jusqu'à 10 min) avec **bascule automatique en synchrone** si une tâche ne supporte pas le mode asynchrone.
  - Option configurable dans *Options avancées* (activée par défaut) et badge `ASYNC` / `background: true` dans l'interface et l'Inspecteur API.
  - Timeouts Express et proxy Vite portés à 11 min (`660 000 ms`) et limite JSON portée à `150mb`.
- **Optimisation automatique 4K des images de référence lourdes** :
  - Les images de référence dépassant `4096 px` (ex. PNG 8K de 76 Mo) ou `10 Mo` sont optimisées tout en conservant **au minimum la résolution 4K (`4096 px`)** et la transparence PNG lorsqu'elle est présente.
  - Les modes **Masque** et **Upscale** conservent toujours le fichier source exact.
  - Affichage du poids et d'un badge `4K` sur les miniatures de référence.
- **Documentation & capture** : ajout de la capture de l'éditeur de calques dans `docs/screenshots/editeur-calques.png` et mise à jour de `README.md`, `docs/CONCEPTION_ET_GUIDE.md` et `AGENTS.md`.

### Corrections
- **Mémorisation indépendante des paramètres par mode** : chaque onglet (`Studio`, `Alpha PNG`, `Calques`, `SVG Live`, `Masque`, `Upscale 8K`, `Perception`) conserve désormais ses propres réglages (`imageSize`, `thinkingLevel`, `aspectRatio`, `mimeType`, `background`, etc.) dans `localStorage`. Passer par *Upscale* (`8K`) ou *Perception* (`high`) ne modifie plus les paramètres des autres modes.
- **Diagnostic enrichi en cas de `504 deadline_exceeded`** : renvoie désormais le statut HTTP `504` avec des conseils précis pour débloquer la génération.

---

## [1.0.0] - 2026-12-09

### Version initiale
- Interface studio complète pour `gemini-nano-banana-3` (`v1beta/interactions`) avec 7 espaces de travail : **Studio & Multi-Tours**, **Fond Transparent Alpha**, **Décomposition Calques**, **SVG Live**, **Masque Binaire**, **Upscale 2K/4K/8K** et **Perception Dense 3D**.
- Grounding temps réel Google Search & Image Search, persistance locale dans `outputs/`, Inspecteur API (JSON, cURL, TypeScript, Python) et lanceurs 1-clic (`start.bat` / `start.command`).
