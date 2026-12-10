# AGENTS.md — Guide Opérationnel pour Agents IA

Ce fichier décrit l'architecture, les contrats API et les invariants techniques de **Nano Banana 3 Studio** afin que tout agent IA puisse **piloter l'application** ou **modifier le code** sans erreur.

## 1. Vue d'ensemble
- **Modèle cible** : `gemini-nano-banana-3` via Google Gen AI SDK (`@google/genai@^3.8.0`), endpoint **`v1beta/interactions`** (`ai.interactions.create`).
- **Stack** : Frontend React 19 + Vite 6 + Tailwind CSS v4 (`src/`) · Backend Express + TypeScript (`server/index.ts`) · Types partagés (`shared/types.ts`).
- **Portabilité** : `npm run build` produit `dist/` (client statique) et `dist-server/server/index.js` (serveur JS pur exécutable par `node` ou `runtime/node.exe` via `start.bat` / `start.command`).
- **Persistance** : chaque génération est écrite dans `outputs/<YYYY-MM-DD_HH-mm-ss>_<mode>_<id>/` (`metadata.json` + `.png`/`.jpg`/`.svg` + toutes les images sources `source.*`, `source_2.*`, …).

## 2. Arborescence clé
| Chemin | Rôle |
| --- | --- |
| `shared/types.ts` | Contrats `StudioRequestPayload`, `StudioResponsePayload`, `GeneratedMediaItem`, enums de modes/tailles/ratios |
| `server/index.ts` | API Express (`/api/*`, `/outputs/*`, SPA `dist/`), construction payload `v1beta/interactions`, sauvegarde disque |
| `src/App.tsx` | Orchestrateur UI des 7 modes, multi-tours, paramètres, pipelines croisés, galerie persistante |
| `src/data/presets.ts` | Définition des 7 modes (`STUDIO_MODES`), presets (`MODE_PRESETS`), `ASPECT_RATIOS` |
| `src/components/MaskCanvas.tsx` | Canvas masque binaire noir/blanc à la résolution naturelle de l'image |
| `src/components/LayerCompositor.tsx` | Éditeur & compositeur RGBA multicouches (barre 1 ligne, plein écran, magnétisme + guides, 16 modes de fusion, déplacer, redimensionner, pivoter, miroir, verrouillage, Solo, opacité, ordre Z, export PNG/`.PSD` & sauvegarde galerie) |
| `src/utils/psdExport.ts` | Export `.PSD` multicouche non fusionné (`ag-psd`, import dynamique) compatible Photoshop & Affinity Photo |
| `docs/EDITEUR_CALQUES.md` | Documentation complète dédiée à l'éditeur de calques (transformations, magnétisme, modes de fusion, plein écran, export `.PSD`, nom de projet, raccourcis) |
| `src/components/SvgLiveEditor.tsx` | Éditeur live des nœuds `<text>` et groupes `<g>` des SVG générés |
| `src/components/CompareSlider.tsx` | Comparateur Avant/Après à rideau + mode superposition + dimensions pixels |
| `src/components/ApiInspectorModal.tsx` | Inspecteur JSON et générateurs cURL / TypeScript / Python |
| `docs/CONCEPTION_ET_GUIDE.md` | Documentation complète (conception, fonctionnalités, guides Humains + Agents) |

## 3. Contrats API locaux (pour pilotage par un agent)
Base URL par défaut : `http://localhost:3001` (ou `http://localhost:5173` en dev avec proxy Vite).

- `GET /api/health` → `{ ok, hasServerApiKey, defaultModel, outputsDir }`
- `GET /api/history` → `{ turns: StudioResponsePayload[], outputsDir }`
- `POST /api/interact`
  - Header optionnel : `x-gemini-api-key: <GEMINI_API_KEY>` (sinon utilise `.env`)
  - Body : `StudioRequestPayload` (voir `shared/types.ts` — supporte `backgroundExecution` activé par défaut avec polling `interactions.get` et bascule auto en synchrone)
  - Retour : `StudioResponsePayload` avec médias déjà persistés dans `outputs/` (`media[i].url` = `/outputs/...`)
- `PATCH /api/history/:id` → renomme un projet (`{ title }`) dans `outputs/:id/metadata.json`
- `POST /api/save-composite` → enregistre un composite édité (base64 PNG + `title` optionnel) dans `outputs/` et renvoie le `StudioResponsePayload` associé
- `DELETE /api/history/:id` → supprime le sous-dossier `:id` dans `outputs/` (protégé contre path traversal)
- `DELETE /api/history` → purge tous les sous-dossiers de `outputs/`
- `POST /api/open-outputs` → ouvre `outputs/` dans Explorer/Finder/xdg-open

## 4. Invariants critiques de l'API `gemini-nano-banana-3`
1. **Pas de paramètres Vertex/Enterprise sur Gemini Developer API** : ne jamais envoyer `generation_config.image_config.person_generation` ni `prominent_people` (provoque `400 invalid_request`).
2. **Transparence = PNG obligatoire** : `response_format.background: "transparent"` exige `mime_type: "image/png"` (JPEG → `400 INVALID_ARGUMENT`).
3. **Masques binaires via annotations** : dans `input[]`, envoyer l'image source avec `annotations: [{ type: "image_metadata", reference_type: "base_image" }]` et le masque binaire (`#FFFFFF` = éditer, `#000000` = protéger, **mêmes dimensions exactes**) avec `reference_type: "mask"`.
4. **Tâches monotours exclusives** : `image_config.task: "svg_layering"` et `"upscale"` ne doivent **pas** être combinés avec `previous_interaction_id` ni `tools` (`google_search`).
5. **Résolutions** : `image_size` attend des majuscules (`"512"`, `"1K"`, `"2K"`, `"4K"`, `"8K"`) ou `"<w>x<h>"` (sans `aspect_ratio` dans ce cas).
6. **Perception dense 3D** : toujours demander `mime_type: "image/png"` sans perte et guider le contrat RGB en langage naturel dans le prompt.

## 5. Commandes de build & validation
```bash
npm run dev     # Développement (Vite 5173 + Express 3001)
npm run build   # OBLIGATOIRE après toute modif : build client + build serveur + tsc --noEmit
npm start       # Lance dist-server/server/index.js sur le port 3001
```

## 6. Hygiène Git & Sécurité
Ne jamais committer : `.env`, `outputs/`, `runtime/`, `node_modules/`, `dist/`, `dist-server/`. Vérifier `git status` avant tout commit.
