# Éditeur & Compositeur de Calques — Guide Complet

L’**Éditeur de Calques** (`src/components/LayerCompositor.tsx`) s’active automatiquement sur toute génération du mode **Calques (`LAYERS`)** ou toute réponse contenant plusieurs calques RGBA. Il permet de recomposer, transformer, fusionner, exporter et sauvegarder vos calques directement dans le Studio, sans logiciel externe.

![Éditeur de calques en mode plein écran](./screenshots/editeur-calques-plein-ecran.png)

---

## 1. Les 3 modes d’affichage & barre compacte sur 1 ligne

La barre d’outils tient sur **une seule ligne** aussi bien dans le Studio qu’en mode Plein écran :
- À gauche : sélecteur de vue (**`Édition` · `Aperçu` · `Grille`**) + bouton icône **Magnétisme** (aimant cyan lorsqu’actif).
- À droite : **Réinitialiser tout (`↺`)**, **`Enregistrer`**, menu unifié **`Exporter ▾`** (PNG, `.PSD`, calques séparés) et bouton **Plein écran (`⛶`)**.

| Mode | Rôle |
| --- | --- |
| **Édition** | Espace interactif complet : sélection d’objets au clic, poignées de transformation, lignes guides magnétiques, inspecteur de transparence/fusion et pile de calques. |
| **Aperçu** | Masque le cadre de sélection et les poignées pour contrôler visuellement la composition finale telle qu’elle sera exportée. |
| **Grille** | Vue en grille éclatée permettant d’inspecter chaque calque PNG isolément (taille, format, téléchargement individuel). |

---

## 2. Sélection intelligente & verrouillage

- **Boîte englobante alpha automatique** : au chargement, chaque calque est analysé côté client afin de calculer le rectangle exact de ses pixels non transparents (*tight alpha bounding box*). Le centre de pivot et les poignées épousent donc **l’objet réel** et non la toile entière.
- **Sélection directe sur le canvas** : un clic sur la scène teste les calques visibles du plus haut au plus bas en tenant compte des transformations (décalage, échelle, rotation, miroir) et de la transparence réelle des pixels. Vous pouvez aussi sélectionner n’importe quel calque depuis la **Pile de calques** à droite.
- **Verrouillage (`Cadenas`)** : le **Calque 0 (Arrière-plan)** est verrouillé par défaut pour éviter tout déplacement involontaire pendant que vous manipulez les sujets au premier plan. Un clic sur le cadenas le déverrouille à tout moment. Même lorsqu’un calque est verrouillé en position, son **opacité** et son **mode de fusion** restent modifiables.

---

## 3. Transformations géométriques

| Action | À la souris (canvas) | Au clavier / panneau droit |
| --- | --- | --- |
| **Déplacer** | Glisser-déposer directement sur le calque sélectionné | Champs **Décalage X / Y (px)** en pixels natifs ; touches **Flèches** (`1 px`) ou **`Maj + Flèches`** (`10 px`) ; maintenir **`Maj`** pendant le glissement pour contraindre sur un axe H ou V |
| **Redimensionner** | Tirer l’une des **4 poignées d’angle** autour de l’objet (mise à l’échelle homothétique fluide quel que soit l’angle) | Curseur **Échelle (`10 %` à `300 %`)** ; cliquer sur le pourcentage pour revenir à `100 %` |
| **Pivoter** | Tirer la **poignée circulaire** au-dessus du cadre de sélection | Curseur **Rotation (`-180°` à `+180°`)**, raccourcis **`-90°`**, **`0°`**, **`+90°`** ; maintenir **`Maj`** pour des crans stricts de `15°` |
| **Retourner (Miroir)** | — | Boutons **Miroir H** (horizontal) et **Miroir V** (vertical) |
| **Réinitialiser** | — | Bouton **↺** dans la carte du calque sélectionné (réinitialise ce calque) ou **Tout réinitialiser** dans la barre supérieure (tous les calques) |

---

## 4. Magnétisme (*Snapping*) & lignes guides

Le bouton **`Magnétisme ON / OFF`** (activé par défaut en mode Édition) facilite les alignements précis :

- **En déplacement** : aimante les bords gauche/droit/haut/bas et les centres H/V du calque déplacé (en tenant compte de sa rotation et de son échelle) sur :
  - les **bords et axes centraux du canvas** (`0 %`, `50 %`, `100 %`),
  - les **bords et centres de tous les autres calques visibles**.
  - Dès qu’un alignement accroche, des **lignes guides cyan** apparaissent en temps réel sur la scène.
- **En rotation** : aimantation douce (`±4°`) sur les angles cardinaux et diagonaux (`0°`, `±45°`, `±90°`, `±135°`, `180°`).
- **En redimensionnement** : aimantation de retour sur `100 %` à proximité de la taille d’origine.
- **Ignorer temporairement** : maintenez **`Alt`** enfoncé pendant un glissement, une rotation ou un redimensionnement pour désactiver le magnétisme le temps du geste.

---

## 5. Transparence & Modes de fusion (*Blend Modes*)

Chaque calque dispose de son propre réglage d’**opacité (`0 % – 100 %`)** et de **16 modes de fusion**, accessibles directement dans l’inspecteur du calque sélectionné (un badge violet indique le mode actif dans la pile de calques) :

| Groupe | Mode de fusion | Usage typique |
| --- | --- | --- |
| **Standard** | `Normal` | Empilement classique RGBA sans mélange de couleurs |
| **Assombrissement** | `Produit (Multiply)` · `Obscurcir (Darken)` · `Densité couleur + (Burn)` | Intégrer des ombres, encres, textures sombres ou fonds clairs dans l’arrière-plan |
| **Éclaircissement** | `Superposition (Screen)` · `Éclaircir (Lighten)` · `Densité couleur - (Dodge)` | Ajouter des lueurs, reflets, néons, étincelles ou halos lumineux |
| **Contraste** | `Incrustation (Overlay)` · `Lumière tamisée (Soft)` · `Lumière crue (Hard)` | Fusionner des textures, grain, éclairages d’ambiance ou effets graphiques |
| **Inversion** | `Différence` · `Exclusion` | Effets artistiques graphiques ou vérification d’alignement pixel |
| **Composantes** | `Teinte (Hue)` · `Saturation` · `Couleur` · `Luminosité` | Recoloriser un élément tout en préservant les ombres/lumières d’origine |

> **Garantie de fidélité 1:1 aperçu ↔ export** : l’aperçu utilise `mix-blend-mode` à l’intérieur d’un conteneur CSS `isolate` (empêchant toute fuite sur le damier d’arrière-plan de l’interface), et l’export utilise exactement les mêmes opérations via `ctx.globalCompositeOperation` sur un canvas HTML5 pleine résolution.

---

## 6. Pile de calques, Solo & ordre Z

Dans la colonne **Pile de calques** (du plus haut plan au plus bas) :
- **Œil (`Afficher / masquer`)** : active ou masque le calque dans la scène et à l’export.
- **Cible (`Solo`)** : isole uniquement ce calque (cliquez à nouveau ou sur **Quitter Solo** pour restaurer la pile).
- **Opacité** : curseur rapide par calque (`0 %` à `100 %`).
- **Flèches `↑` / `↓`** : modifie l’ordre d’empilement (Z-index) des calques.
- **Téléchargement individuel** : télécharge le PNG natif d’un seul calque.

---

## 7. Mode Plein écran

Cliquez sur **`Plein écran`** dans la barre d’outils pour passer l’éditeur sur **100 % de la fenêtre** :
- Le canvas s’agrandit automatiquement pour exploiter toute la hauteur disponible (`calc(100vh - 155px)`), idéal pour travailler précisément sur des compositions 2K/4K.
- Le sélecteur d’arrière-plan (**damier sombre**, **damier clair**, **noir**, **blanc**) est intégré directement dans la barre supérieure afin de tester vos contours transparents et modes de fusion sans quitter le plein écran.
- Appuyez sur **`Échap`** ou cliquez sur **`Quitter (Échap)`** pour revenir à la vue Studio normale.

![Éditeur de calques intégré au Studio](./screenshots/editeur-calques.png)

---

## 8. Nom de projet, Exportation (.PNG / .PSD) & Sauvegarde Galerie

### Nom de projet personnalisé
Vous pouvez renommer n’importe quelle création directement depuis le champ **`Nommer ce projet…`** (icône crayon dans la barre supérieure du résultat, ou dans la barre plein écran de l’éditeur). Le nom est immédiatement sauvegardé dans `metadata.json` (`PATCH /api/history/:id`), affiché en titre dans la **Galerie**, et utilisé automatiquement pour nommer tous vos fichiers exportés (`<nom-du-projet>.png`, `<nom-du-projet>.psd`, `<nom-du-projet>-calque-X.png`) ainsi que les dossiers enregistrés dans `outputs/`.

### Actions d’enregistrement et menu `Exporter ▾`

| Action | Comportement |
| --- | --- |
| **Enregistrer** | Rend la composition visible (transformations, opacités, modes de fusion et ordre Z) à la **résolution native complète**, puis l’enregistre sur disque dans `outputs/` (avec le nom du projet) via `POST /api/save-composite` et l’ajoute en haut de la **Galerie**. |
| **Exporter ▾ → Exporter PNG** | Télécharge directement le PNG composite fusionné à la résolution native sans perte. |
| **Exporter ▾ → Exporter `.PSD` (non fusionné)** | Génère un fichier **Adobe Photoshop `.PSD` multicouche** (via `ag-psd`, chargé à la demande) **compatible Photoshop, Affinity Photo, Photopea, GIMP, Krita et Procreate**. Chaque calque reste **séparé et éditable** avec son nom, son canal alpha RGBA, sa position/transformation, son opacité, sa visibilité (y compris les calques masqués), son verrouillage de position, son ordre Z et son **mode de fusion** (les 16 modes sont préservés). Un aperçu composite et une miniature sont embarqués. |
| **Exporter ▾ → Tous les calques (N PNG)** | Télécharge l’ensemble des calques PNG originaux séparément. |

---

## 9. Raccourcis clavier récapitulatif

| Raccourci | Effet |
| --- | --- |
| `Flèches` (`←` `→` `↑` `↓`) | Déplace le calque sélectionné de **1 px** (résolution native) |
| `Maj + Flèches` | Déplace le calque sélectionné de **10 px** |
| `Maj` + glisser-déposer | Contraint le déplacement sur un seul axe (horizontal ou vertical) |
| `Maj` + poignée de rotation | Force la rotation par crans de **15°** |
| `Alt` + glisser / pivoter / redimensionner | Désactive temporairement le **magnétisme** |
| `Échap` | Quitte le mode **Plein écran** |
