# Nano Banana 3 Studio — Démarche de Conception, Fonctionnalités & Guides (Humains + Agents IA)

Ce document consigne la **démarche d'ingénierie**, la **description exhaustive des fonctionnalités** et le **mode d'emploi complet** de **Nano Banana 3 Studio** (`nanobanana-3-studio`), aussi bien pour un **utilisateur humain** que pour un **agent IA** souhaitant piloter ou étendre l'application.

---

## 1. Démarche de conception

### 1.1 Objectif initial et contraintes
L'objectif était de créer une application web locale, esthétique et complète permettant d'exploiter **100 % des capacités de l'API Google DeepMind Nano Banana 3** (`gemini-nano-banana-3`), tout en répondant à quatre exigences pratiques :
1. **Fidélité stricte au protocole officiel** : s'appuyer sur la nouvelle **Interactions API** (`v1beta/interactions`) plutôt que sur d'anciens schémas partiels.
2. **Interactivité visuelle réelle** : ne pas se contenter d'afficher un `<img>`, mais offrir de véritables outils de studio pour chaque capacité nouvelle (peinture de masque binaire, compositeur de calques RGBA, édition live des balises SVG, comparateur Avant/Après et superposition pour les cartes 3D).
3. **Portabilité Windows / macOS / Linux** : un dossier autonome lançable d'un double-clic (`start.bat` / `start.command`), capable d'embarquer `runtime/node.exe` hors-ligne sur Windows.
4. **Persistance locale & publication GitHub sécurisée** : sauvegarder automatiquement toutes les créations sur disque (`outputs/`) tout en garantissant qu'aucune clé API, aucun binaire lourd ni aucune image privée ne fuite dans un dépôt GitHub public.

### 1.2 Vérification des contrats du SDK (`@google/genai@3.8.0`)
Plutôt que de deviner les paramètres REST, la conception s'est appuyée directement sur les définitions TypeScript officielles du package `@google/genai@3.8.0` (`node_modules/@google/genai/dist/genai.d.ts`), ce qui a permis d'identifier des contrats critiques :
- **Masques binaires** : le rôle d'une image d'entrée ne passe pas par un champ `role`, mais par `annotations: [{ type: "image_metadata", reference_type: "base_image" | "mask" }]` dans `ImageContent`, avec obligation que le masque corresponde **exactement aux dimensions en pixels** de l'image de base.
- **Format de sortie (`response_format`)** : `ImageResponseFormat` accepte `aspect_ratio` (y compris les formats panoramiques étendus `1:4`, `4:1`, `1:8`, `8:1`), `image_size` (`512`, `1K`, `2K`, `4K`, `8K` ou `WxH`), `mime_type` (`image/png` | `image/jpeg`), et `background` (`auto` | `opaque` | `transparent`).
- **Tâches spécialisées (`generation_config.image_config.task`)** : `"svg_layering"` (SVG vectoriel + aperçu PNG) et `"upscale"` (suréchantillonnage direct sans prompt).
- **Grounding temps réel** : `tools: [{ type: "google_search", search_types: ["web_search", "image_search"] }]`.
- **Édition multi-tours stateful** : `previous_interaction_id` évite de renvoyer des dizaines de Mo de base64 à chaque itération.

### 1.3 Garde-fous découverts et intégrés côté serveur
Lors de la validation en conditions réelles sur la **Gemini Developer API** (Google AI Studio), plusieurs règles strictes de validation ont été verrouillées dans `server/index.ts` :
- **Exclusion des paramètres Enterprise/Vertex** : `person_generation` et `prominent_people` provoquent une erreur `400 invalid_request` sur la Gemini Developer API (réservés à Vertex / Enterprise Agent Platform). Le backend les filtre systématiquement.
- **Cohérence transparence / MIME** : dès que `background === "transparent"` (ou en mode `perception`), le backend force `mime_type: "image/png"` pour éviter les `400 INVALID_ARGUMENT` avec JPEG.
- **Exclusivité des tâches monotours** : lorsque `task` vaut `"svg_layering"` ou `"upscale"`, le serveur omet automatiquement `previous_interaction_id` et `tools` (`google_search`), qui sont mutuellement exclusifs.
- **Exécution asynchrone (`background: true` + polling) et timeouts étendus** : `server/index.ts` lance par défaut les requêtes en mode asynchrone avec polling `ai.interactions.get(id)` (jusqu'à 10 min, avec bascule automatique en synchrone si non supporté et diagnostic enrichi sur `504 deadline_exceeded`), évitant les timeouts synchrones sur les rendus `4K`/`8K` ou `thinking_level: high`. Les timeouts Express et proxy Vite sont étendus à 11 min (`660 000 ms`) et la limite JSON à `150mb`.
- **Optimisation 4K des références lourdes** : côté client (`optimizeReferenceImage`), les images de référence dépassant `4096 px` (ex. PNG 8K de 76 Mo) ou `10 Mo` sont optimisées en conservant une résolution **4K** (`4096 px` max) et le canal alpha PNG lorsqu'il est présent ; les modes **Masque** et **Upscale** conservent toujours le fichier exact.
- **Mémorisation des paramètres par mode** : chaque onglet mémorise ses propres réglages (`imageSize`, `thinkingLevel`, `aspectRatio`, `mimeType`, `background`, etc.) afin que le passage par *Upscale* (`8K`) ou *Perception* (`high`) ne modifie plus les autres modes.

### 1.4 Architecture globale

```mermaid
flowchart LR
    U["Utilisateur / Agent IA"] --> UI["Frontend React 19 + Vite + Tailwind\n(dist/)"]
    U -.->|"Appels REST directs"| API
    UI -->|"HTTP JSON /api/* & /outputs/*"| API["Backend Express autonome\n(dist-server/server/index.js)"]
    API -->|"@google/genai v1beta\ninteractions.create"| GEM["Gemini API\ngemini-nano-banana-3"]
    API <-->|"Lecture / Écriture"| DISK["Disque local\noutputs/<timestamp>_<mode>_<id>/"]
```

### 1.5 Choix d'architecture pour la portabilité et la persistance
- **Double build propre** : `npm run build` compile le frontend (`vite build` → `dist/`) **et** le serveur TypeScript en JavaScript pur (`tsc -p tsconfig.server.json` → `dist-server/server/index.js`). En production (`start.bat`), seul `node.exe` est nécessaire — aucun compilateur TypeScript (`tsx`) n'est requis au lancement.
- **Résolution dynamique des chemins** : `resolveProjectRoot()` dans `server/index.ts` localise la racine du projet (`package.json`) aussi bien en mode dev (`server/index.ts`) qu'en mode compilé (`dist-server/server/index.js`).
- **Persistance légère** : les médias générés sont écrits en fichiers natifs (`.png`, `.jpg`, `.svg`) dans `outputs/<YYYY-MM-DD_HH-mm-ss>_<mode>_<id>/` accompagnés d'un `metadata.json`. Le serveur renvoie ensuite des URLs `/outputs/...` au lieu d'énormes chaînes base64 en RAM, ce qui garde l'interface fluide même avec des dizaines d'images 4K/8K.
- **Clé API sans fuite** : la clé peut être stockée dans le `localStorage` du navigateur (envoyée par header `x-gemini-api-key`) ou dans `.env` côté serveur (ignoré par `.gitignore`).

---

## 2. Description détaillée des fonctionnalités

### 2.1 Les 7 espaces de travail (onglets supérieurs)

| Mode | Badge | Paramètres API clés | Outils interactifs dédiés |
| --- | --- | --- | --- |
| **Studio & Multi-Tours** | `CORE` | `previous_interaction_id`, jusqu'à 14 `image` en `input`, `tools: google_search` (`web_search`, `image_search`), `thinking_level`, `seed`, `system_instruction` | Chaînage stateful de tours, sélecteur de couleurs `#HEX` et polices, affichage des pensées (*Thinking*) et sources de grounding |
| **Fond Transparent Alpha** | `RGBA` | `response_format.background: "transparent"`, `mime_type: "image/png"` | Prévisualisation sur 4 fonds commutables (damier sombre, damier clair, noir pur, blanc pur) |
| **Décomposition Calques** | `LAYERS` | `thinking_level: "high"`, prompt structuré multi-calques RGBA | **Éditeur & Compositeur de calques** ([guide complet](./EDITEUR_CALQUES.md)) : mode **Plein écran**, **magnétisme** + lignes guides, **16 modes de fusion** + opacité 1:1, déplacer/redimensionner/pivoter/miroir/verrouillage, sélection par objet alpha, Aperçu propre, Grille éclatée, mode **Solo**, ordre Z, export PNG pleine résolution et enregistrement galerie (`POST /api/save-composite`) |
| **SVG Multicouches** | `VECTOR` | `generation_config.image_config.task: "svg_layering"` (monotour) | **Éditeur SVG Live** : détection automatique des `<text>` éditables en direct, affichage/masquage des groupes `<g>`, éditeur de code XML brut, bascule aperçu PNG, export `.svg` modifié |
| **Masque Binaire** | `MASK` | `annotations: [{ type: "image_metadata", reference_type: "base_image" \| "mask" }]` | **Canvas de peinture** à la résolution native (pinceau, gomme, taille, inversion, annulation) + comparateur Avant/Après |
| **Upscale 2K / 4K / 8K** | `8K` | `generation_config.image_config.task: "upscale"`, `image_size: "2K" \| "4K" \| "8K"` | Comparateur **Avant / Après** à rideau avec lecture automatique des dimensions exactes en pixels (avant → après) |
| **Perception Dense 3D** | `VISION` | `mime_type: "image/png"` (sans perte), `thinking_level: "high"`, contrats RGB en langage naturel | Presets **Segmentation d'instances**, **Depth métrique** (y compris à travers le verre), **Normales de surface 3D**, avec mode **Superposition** à opacité réglable |

### 2.2 Fonctionnalités transversales
- **Pipelines croisés en 1 clic** : sous chaque image générée (ou rechargée depuis l'historique), des boutons permettent de l'envoyer immédiatement comme entrée vers *Décomposer*, *Masquer*, *Upscale 8K*, *Depth/Normals* ou *+ Référence*.
- **Galerie persistante (`outputs/`) & rechargement complet en 1 clic** : chargement automatique au démarrage depuis le disque, bouton **`outputs/`** pour ouvrir le dossier dans l'Explorateur Windows / Finder macOS, renommage par projet (`PATCH /api/history/:id`), **rechargement complet** au clic sur une vignette (bascule dans le mode d'origine et restaure prompt, résolution, ratio, thinking, seed, grounding et toutes les images de référence sources), suppression individuelle ou purge globale.
- **Inspecteur API Développeur** : accessible à tout moment (même avant de lancer une requête) pour inspecter le payload JSON exact, la réponse brute tronquée proprement sur les base64, la latence, l'`interaction.id`, et copier la requête prête à l'emploi en **cURL**, **TypeScript (`@google/genai`)** ou **Python (`google-genai`)**.

---

## 3. Guide d'utilisation — Pour les Humains

### 3.1 Installation et lancement

#### Sur Windows (mode 1-clic portable)
1. Ouvrez le dossier `nanobanana-3-studio`.
2. Double-cliquez sur **`start.bat`**.
   - Si `runtime\node.exe` est présent dans le dossier, aucune installation de Node.js n'est requise.
   - Sinon, `start.bat` utilise le Node.js du PC ou le télécharge automatiquement au premier lancement.
3. Votre navigateur s'ouvre automatiquement sur **`http://localhost:3001`**.
4. Pour arrêter l'application, fermez simplement la fenêtre noire du terminal (ou faites `Ctrl+C`).

#### Sur macOS / Linux
1. Vérifiez que Node.js 20+ est installé (`node -v` ou `brew install node`).
2. Rendez le script exécutable une seule fois : `chmod +x start.command`.
3. Double-cliquez sur **`start.command`** (ou lancez `./start.command` dans le terminal).

### 3.2 Configurer sa clé API Gemini
> Le modèle `gemini-nano-banana-3` nécessite une clé API Google AI Studio reliée à un compte **paid tier** (facturation activée).

- **Méthode rapide (interface)** : collez votre clé dans le champ en haut à droite (`Collez votre GEMINI_API_KEY...`). Elle est mémorisée localement dans votre navigateur.
- **Méthode fichier `.env`** : copiez `.env.example` en `.env` et renseignez :
  ```env
  GEMINI_API_KEY=AIza...
  PORT=3001
  ```

### 3.3 Workflows pas-à-pas

#### A. Générer et affiner en multi-tours
1. Restez sur l'onglet **Studio**.
2. Saisissez un prompt (ou cliquez sur un preset) ; vous pouvez cliquer sur des pastilles `#HEX` ou une police pour les injecter dans votre prompt.
3. Optionnel : glissez-déposez jusqu'à **14 images de référence** (personnages, produits, styles) et activez **Web Search / Image Search** pour ancrer le visuel dans le réel.
4. Cliquez sur **Générer avec Nano Banana 3** (raccourci clavier : `Ctrl+Entrée` / `Cmd+Entrée`).
5. Une fois l'image affichée, le badge **`Multi-tour actif`** s'allume automatiquement : décrivez simplement votre retouche suivante (ex. *"Change le ciel pour un coucher de soleil doré et remplace le titre par ÉTÉ 2026"*) sans réimporter l'image. Cliquez sur **`Multi-tour actif ×`** pour repartir de zéro.

#### B. Créer un sticker ou détourage transparent
1. Passez sur **Alpha PNG**.
2. Décrivez l'objet à générer (ou importez une image à détourer).
3. Testez la propreté des bords avec les 4 boutons d'arrière-plan en haut du résultat (damier sombre, damier clair, noir, blanc).

#### C. Décomposer une image en calques exploitables
1. Depuis une image existante, cliquez sur **Décomposer** (ou importez une image dans l'onglet **Calques**).
2. Ajustez si besoin la liste des calques voulus dans le prompt, puis lancez.
3. Utilisez la vue **Édition** (et le bouton **Plein écran** pour travailler en grand format) pour déplacer avec **magnétisme**, redimensionner, pivoter, retourner (miroir H/V), verrouiller, ou ajuster la **transparence** et le **mode de fusion** de chaque calque (voir le [guide complet de l'Éditeur de Calques](./EDITEUR_CALQUES.md)).
4. Cliquez sur **Exporter PNG** pour télécharger la composition modifiée à pleine résolution, ou sur **Enregistrer** pour la sauvegarder directement dans `outputs/` et la Galerie.

#### D. Générer et éditer un SVG vectoriel en direct
1. Allez dans **SVG Live** et décrivez votre affiche, badge ou carte.
2. Une fois généré, utilisez le panneau **Textes éditables** à droite pour modifier les titres en temps réel sans refaire d'appel API, ou masquez des groupes `<g>`.
3. Cliquez sur **Télécharger .SVG** pour récupérer votre fichier modifié (directement éditable dans Figma / Illustrator).

#### E. Retoucher une zone précise au masque binaire
1. Allez dans **Masque** et importez une image (ou cliquez sur **Masquer** depuis une sortie).
2. Peignez en rouge la zone à modifier (réglez la taille du pinceau, utilisez la gomme ou **Inverser**).
3. Décrivez la modification souhaitée puis lancez : seules les zones peintes sont modifiées ; le comparateur Avant/Après s'affiche automatiquement.

#### F. Passer une image en 4K / 8K ou extraire Depth / Normals
- **Upscale 8K** : importez une image, sélectionnez `2K`, `4K` ou `8K`, cliquez sur **Upscaler**. Inspectez les dimensions exactes avant/après dans la barre du comparateur.
- **Perception** : importez une photo, choisissez un preset (*Segmentation*, *Depth*, *Depth à travers le verre*, *Normales 3D*), lancez, puis basculez entre le mode **Rideau** et le mode **Superposition**.

### 3.4 Retrouver ses images et publier sur GitHub
- Toutes vos créations sont sauvegardées automatiquement dans `nanobanana-3-studio/outputs/`. Cliquez sur le bouton **`outputs/`** dans la galerie pour ouvrir le dossier.
- Pour publier votre propre dépôt GitHub public sans risque (`.gitignore` exclut déjà `.env`, `outputs/`, `runtime/`, `node_modules/`, `dist/`, `dist-server/`) :
  ```bash
  cd nanobanana-3-studio
  git init
  git add .
  git status   # vérifiez qu'aucun .env, runtime/ ni outputs/ n'apparaît
  git commit -m "Initial commit: Nano Banana 3 Studio"
  ```

---

## 4. Guide d'utilisation — Pour les Agents IA

> Un résumé opérationnel dédié aux agents de codage est également présent à la racine dans [`AGENTS.md`](../AGENTS.md).

### 4.1 Piloter Nano Banana 3 Studio via son API HTTP locale
Lorsque le serveur tourne (`http://localhost:3001`), un agent IA peut piloter toutes les capacités de Nano Banana 3 via de simples appels HTTP JSON, en profitant automatiquement des garde-fous, du décodage SVG et de la sauvegarde sur disque dans `outputs/`.

#### Endpoints disponibles
- **`GET /api/health`**
  Vérifie que le serveur est prêt, si `GEMINI_API_KEY` est configurée dans `.env`, et renvoie `outputsDir`.
- **`GET /api/history`**
  Liste toutes les générations persistées dans `outputs/` (triées de la plus récente à la plus ancienne), avec URLs servies sous `/outputs/<folder>/<filename>`.
- **`POST /api/interact`**
  Exécute une interaction `gemini-nano-banana-3`, enregistre les fichiers sur disque et renvoie un `StudioResponsePayload`.
  - Header optionnel : `x-gemini-api-key: <CLE>` (prioritaire sur `process.env.GEMINI_API_KEY`).
  - Corps JSON : `StudioRequestPayload` (défini dans `shared/types.ts`).
- **`PATCH /api/history/:id`**
  Renomme un projet (`{ "title": "Mon projet" }`) en mettant à jour `metadata.json` dans `outputs/:id/`.
- **`POST /api/save-composite`**
  Enregistre une composition éditée (PNG base64 + `title` optionnel) dans `outputs/` avec son `metadata.json` et renvoie le `StudioResponsePayload` prêt pour la galerie.
- **`DELETE /api/history/:id`** / **`DELETE /api/history`**
  Supprime un dossier de génération précis ou vide `outputs/`.
- **`POST /api/open-outputs`**
  Ouvre `outputs/` dans le gestionnaire de fichiers de l'OS.

#### Exemple d'appel agentique (`POST /api/interact`)
```bash
curl -s -X POST "http://localhost:3001/api/interact" \
  -H "Content-Type: application/json" \
  -H "x-gemini-api-key: $GEMINI_API_KEY" \
  -d '{
    "mode": "svg",
    "prompt": "Minimalist geometric badge reading NANO BANANA 3",
    "task": "svg_layering",
    "aspectRatio": "1:1",
    "imageSize": "2K",
    "thinkingLevel": "medium",
    "includeTextOutput": true
  }'
```

La réponse contient :
- `turnId` & `savedFolder` : nom du sous-dossier créé dans `outputs/`
- `interactionId` : réutilisable dans `previousInteractionId` pour les tours suivants (hors `svg_layering` et `upscale`)
- `media[]` : liste des fichiers générés avec `url` (`/outputs/...`), `filename`, `mimeType`, `isSvg`, `svgText` (si SVG), `sizeBytes`
- `texts[]`, `thoughts[]`, `grounding` (`queries[]`, `results[]`)
- `requestPayload` & `rawResponsePreview` (base64 tronqués pour audit rapide)

### 4.2 Cartographie du code source (pour maintenance ou extension par un agent)
- `shared/types.ts` — Source de vérité des contrats TypeScript partagés client ↔ serveur.
- `server/index.ts` — Serveur Express, construction du payload `v1beta/interactions` (`buildInteractionParams`), extraction multi-étapes (`steps`, `outputs`, `output_image`), persistance `outputs/` (`saveTurnToDisk`, `loadHistoryFromDisk`).
- `src/App.tsx` — État global du studio, 7 modes, barre supérieure, panneau paramètres, pipelines croisés, galerie.
- `src/data/presets.ts` — Métadonnées des modes, presets de prompts, ratios supportés, nuanciers et polices.
- `src/components/MaskCanvas.tsx` — Peinture de masque et export PNG binaire (`#FFFFFF` / `#000000`) aligné à la résolution naturelle.
- `src/components/LayerCompositor.tsx` — Éditeur & compositeur de calques RGBA (barre compacte 1 ligne, menu Exporter PNG/`.PSD`/calques, détection de boîte englobante alpha, magnétisme + lignes guides, 16 modes de fusion 1:1, mode plein écran, déplacer/redimensionner/pivoter/miroir/verrouillage, Solo, opacité, ordre Z, sauvegarde galerie).
- `src/utils/psdExport.ts` — Générateur `.PSD` multicouche non fusionné (`ag-psd`, chargé dynamiquement) compatible Photoshop & Affinity Photo.
- `src/components/SvgLiveEditor.tsx` — Parsing DOM XML du SVG (`<text>`, `<g>`), édition live et sérialisation.
- `src/components/CompareSlider.tsx` — Comparateur rideau Avant/Après + mode superposition + lecture des dimensions pixels.
- `src/components/ApiInspectorModal.tsx` — Inspecteur JSON & générateurs de code (cURL / TypeScript / Python).
- `src/utils/studio.ts` — Utilitaires base64/URL/fichiers/téléchargement et formateurs de snippets.

### 4.3 Commandes de développement et vérification
```bash
npm run dev          # Lance Vite (5173) + tsx watch Express (3001)
npm run build        # Compile dist/ (Vite), dist-server/ (tsc) et vérifie les types (tsc --noEmit)
npm start            # Lance le serveur de production compilé (3001)
```

### 4.4 Invariants à ne jamais casser lors d'une modification
1. **Ne jamais renvoyer `person_generation` ni `prominent_people`** vers la Gemini Developer API (`400 invalid_request`).
2. **Ne jamais envoyer `image/jpeg` avec `background: "transparent"`** (forcer `image/png`).
3. **Ne jamais combiner `task: "svg_layering"` ou `task: "upscale"`** avec `previous_interaction_id` ou `tools`.
4. **Toujours rebuilder `dist/` ET `dist-server/` (`npm run build`)** après toute modification du code pour que `start.bat` / `start.command` restent synchronisés.
5. **Ne jamais retirer `.env`, `outputs/` ni `runtime/` de `.gitignore`**.
