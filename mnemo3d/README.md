# Cosette 3D

Modèle, rig et animations de Cosette, entièrement générés par script dans Blender (reproductible).

```bash
blender -b --factory-startup -P build_mnemo.py -- --out .          # mnemo.blend + mnemo.glb
blender -b mnemo.blend -P render_previews.py -- previews --size 360  # images de contrôle
```

- `mnemo.glb` : 335 Ko, compression Draco, **un seul mesh skinné** (`MnemoBody`) et un seul matériau. Utilisé par le jeu
  (`../game/public/mnemo/mnemo.glb`). L'UV de chaque sommet porte sa zone (cape, masque, yeux, cœur, circuit…) et,
  pour la cape, son poids d'ondulation (anneau de progression : son angle). Voir `merge_parts()` dans `build_mnemo.py`.
- Os : `root > float > {body > core, look > head > {eye_*, eyeArc_*, mouth, feather}, hand_L, hand_R}`.
  `look` n'est jamais animé : le code y ajoute le suivi du regard.
- Clips : `idle`, `talk`, `think`, `point`, `celebrate`, `sleep` (boucles), `wake`, `appear`, `disappear`.

## Rendu et animations ajoutées (jeu : `game/example/mnemo/Mnemo3D.tsx`, `mnemoLook.ts`)

- **3 draw calls** au lieu de 39 :
  - le corps, en toon à 3 paliers nets ;
  - un contour fin en coque inversée (≈ 1,6 px quelle que soit la distance) ;
  - des halos doux sur les yeux et le cœur.
- Par-dessus chaque clip, avec des transitions douces, s'ajoutent :
  - une respiration et un flottement ;
  - des micro-mouvements de la tête et des clignements aléatoires ;
  - un battement du cœur qui accélère avec memoryProgress ;
  - de la lumière qui court dans le circuit ;
  - une cape qui ondule (vertex shader) et traîne derrière les déplacements (ressort, sans physique).
- memoryProgress règle la lueur du cœur, de l'anneau, du circuit et des yeux. Il dessine aussi l'arc de progression.
- Hors écran, les couches ajoutées s'arrêtent ; quand l'onglet est caché, la boucle de rendu s'arrête d'elle-même.
- `prefers-reduced-motion` : les clips restent figés sur une pose et seule une respiration lente reste.
  Pas d'ondulation, de particules ni de clignements.
- Visionneuse : `game/example/mnemo-viewer.html?clip=idle&move=1` (fps et draw calls affichés).
- Vidéos avant/après : `python -I record_states.py <url visionneuse> <dossier>`, résultats dans `previews/before-after/`.
- `previews/` : vues face / 3/4 / profil / dos et vidéo des 9 clips.
