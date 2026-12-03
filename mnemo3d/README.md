# Cosette 3D

Modèle, rig et animations de Cosette, entièrement générés par script dans Blender (reproductible).

```bash
blender -b --factory-startup -P build_mnemo.py -- --out .          # mnemo.blend + mnemo.glb
blender -b mnemo.blend -P render_previews.py -- previews --size 360  # images de contrôle
```

- `mnemo.glb` : 387 Ko, compression Draco. Utilisé par le jeu (`../game/public/mnemo/mnemo.glb`).
- Os : `root > float > {body > core, look > head > {eye_*, eyeArc_*, mouth, feather}, hand_L, hand_R}`.
  `look` n'est jamais animé : le code y ajoute le suivi du regard.
- Clips : `idle`, `talk`, `think`, `point`, `celebrate`, `sleep` (boucles), `wake`, `appear`, `disappear`.
- memoryProgress (0 → 1) est appliqué à l'exécution : intensité des matériaux `M_Core`, `M_Ring`, `M_Circuit`,
  et arc de progression sur `M_Ring` (UV.u = angle de 0 à 1, sens horaire depuis midi).
- `previews/` : vues face / 3/4 / profil / dos et vidéo des 9 clips.
