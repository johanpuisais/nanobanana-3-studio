# 🍌 Nano Banana 3 Studio

Application web complète pour exploiter toutes les capacités de l'API **Google DeepMind Nano Banana 3** (`gemini-nano-banana-3`) via l'**Interactions API** (`v1beta/interactions`).

![Nano Banana 3 Studio — SVG multicouche éditable](./docs/screenshots/svg-live-calques.png)

## Captures d'écran

| Studio — génération & galerie | Éditeur de calques — plein écran, magnétisme & fusion |
| :---: | :---: |
| ![Studio](./docs/screenshots/studio-generation.png) | ![Éditeur de calques plein écran](./docs/screenshots/editeur-calques-plein-ecran.png) |

| SVG Live — code et textes éditables | Inspecteur API — JSON, cURL, TypeScript & Python |
| :---: | :---: |
| ![Code SVG](./docs/screenshots/svg-code-editable.png) | ![Inspecteur API](./docs/screenshots/inspecteur-api.png) |

## Fonctionnalités

- **Studio & Édition Multi-Tours** : chaînage stateful (`previous_interaction_id`), jusqu'à **14 images de référence** (avec optimisation automatique préservant la résolution **4K** et la transparence alpha pour les images très lourdes/8K), mémorisation des paramètres par mode, injection rapide de codes couleurs `#HEX` et polices, ratios étendus (`1:1`, `16:9`, `21:9`, `1:4`, `4:1`, `1:8`, `8:1`), dimensions personnalisées `WxH`, résolutions `512 / 1K / 2K / 4K / 8K`, `thinking_level`, `seed`, `system_instruction`.
- **Exécution Asynchrone Anti-Timeout (`background: true`)** : exécution en arrière-plan avec polling `interactions.get()` (et bascule automatique en synchrone si non supporté) pour éviter les timeouts `504 deadline_exceeded` sur les rendus lourds.
- **Google Search & Image Grounding** : `tools: [{ type: "google_search", search_types: ["web_search", "image_search"] }]` avec affichage des requêtes et sources.
- **Fond Transparent Alpha (RGBA)** : `background: "transparent"` + prévisualisation sur damier clair/sombre/noir/blanc.
- **Décomposition & Édition de Calques** : éditeur et compositeur interactif complet (**barre unique compacte**, **mode plein écran**, **magnétisme** avec lignes guides sur bords/centres/autres calques, **16 modes de fusion** et **opacité** synchronisés 1:1 aperçu ↔ export, sélection directe par objet alpha, déplacer, redimensionner, pivoter, miroir H/V, verrouillage, Solo, ordre Z, **nom de projet éditable**, export **PNG** et **`.PSD` multicouche non fusionné** compatible **Photoshop & Affinity Photo**, sauvegarde directe dans `outputs/` & la Galerie — voir [guide dédié](./docs/EDITEUR_CALQUES.md)).
- **SVG Multicouches Éditables (`svg_layering`)** : modification en direct des nœuds `<text>`, visibilité des groupes `<g>`, éditeur de code SVG, export `.svg` et `.png`.
- **Édition par Masque Binaire (`reference_type: "mask"`)** : canvas de peinture intégré générant automatiquement un masque binaire noir/blanc à la résolution exacte de l'image source.
- **Upscaling Direct (`task: "upscale"`)** : suréchantillonnage 2K / 4K / 8K avec comparateur Avant/Après et lecture des dimensions en pixels.
- **Perception Visuelle Dense 3D** : segmentation d'instances, cartes de profondeur métrique (*Depth Maps*) et normales de surface 3D avec superposition réglable.
- **Sauvegarde automatique dans `outputs/`, nommage & rechargement de projets** : chaque génération (PNG, calques, SVG, **toutes les images sources/références** et `metadata.json`) est enregistrée localement, renommable en 1 clic dans la barre de résultat (nom réutilisé pour tous les exports PNG / `.PSD` / SVG et la sauvegarde), et **cliquer sur une vignette de la galerie recharge automatiquement le mode, le prompt, tous les paramètres API et les images de référence initiales** pour relancer ou itérer en 1 clic.
- **Inspecteur API Développeur** : payload JSON exact, réponse brute, et snippets copiables en **cURL**, **TypeScript (`@google/genai`)** et **Python (`google-genai`)**.

---

## Démarrage rapide

### Windows (1 clic)
Double-cliquez sur **`start.bat`** :
- Utilise `runtime\node.exe` s'il est présent (mode 100 % portable hors-ligne), sinon le `node` installé sur le PC, sinon télécharge automatiquement Node.js 22 LTS portable.
- Installe et compile automatiquement au premier lancement si nécessaire.
- Ouvre automatiquement votre navigateur sur `http://localhost:3001`.

### macOS / Linux
Prérequis : **Node.js 20+** (`brew install node` sur macOS).
```bash
chmod +x start.command
./start.command
```
Ou en double-cliquant sur `start.command` dans le Finder (macOS).

### Mode développement
```bash
npm install
npm run dev
```
- Frontend Vite : `http://localhost:5173`
- API Backend Express : `http://localhost:3001`

---

## Mettre à jour sans perdre vos travaux passés

Vos créations (**`outputs/`**), votre clé API (**`.env`**) et votre runtime portable (**`runtime/`**) sont exclus de Git et des archives de Release : ils ne sont **jamais écrasés** lors d'une mise à jour.

- **Installation via Git (`git clone`)** : fermez l'application puis double-cliquez sur **`update.bat`** (Windows) ou lancez **`./update.command`** (macOS/Linux) — ou exécutez manuellement `git pull --ff-only && npm install && npm run build`.
- **Installation via ZIP (GitHub Releases)** : décompressez la nouvelle version dans un nouveau dossier, copiez simplement vos dossiers **`outputs/`** (et **`runtime/`** si présent) ainsi que votre fichier **`.env`** depuis l'ancien dossier vers le nouveau, puis lancez `start.bat` / `start.command`.

---

## Configuration de la clé API

> **Prérequis** : Le modèle `gemini-nano-banana-3` nécessite une clé **Gemini API** (Google AI Studio) associée à un compte avec facturation activée (*paid tier*).

Deux options au choix :
1. **Dans l'interface** : collez votre `GEMINI_API_KEY` dans la barre supérieure (stockée uniquement dans le `localStorage` de votre navigateur).
2. **Via fichier `.env`** : copiez `.env.example` en `.env` et renseignez `GEMINI_API_KEY=votre_cle`.

---

## Sécurité & Publication sur GitHub

Le fichier `.gitignore` exclut automatiquement :
- `.env` (clé API)
- `outputs/` (vos images générées et historique local)
- `runtime/` (binaire `node.exe` portable Windows)
- `node_modules/`, `dist/`, `dist-server/`

Vous pouvez donc initialiser et publier votre dépôt sereinement :
```bash
git init
git add .
git commit -m "Initial commit: Nano Banana 3 Studio"
```

## Documentation complète

- **Guide complet de l'Éditeur de Calques** : [`docs/EDITEUR_CALQUES.md`](./docs/EDITEUR_CALQUES.md)
- **Conception, fonctionnalités & guides (Humains + Agents IA)** : [`docs/CONCEPTION_ET_GUIDE.md`](./docs/CONCEPTION_ET_GUIDE.md)
- **Guide opérationnel rapide pour Agents IA** : [`AGENTS.md`](./AGENTS.md)
- **Historique des versions** : [`CHANGELOG.md`](./CHANGELOG.md)

## Licence

MIT — voir [LICENSE](./LICENSE).
