# context-mascot
Projet développé dans le cadre de la 20ᵉ édition de la Nuit de l'Info 2026, en réponse au défi « Faire revenir une mascotte d'antan », proposé par le CESI Arras. L'objectif est de concevoir une mascotte web interactive, contextuelle et accessible, capable d'accompagner les utilisateurs et d'améliorer leur expérience de navigation.

## Contenu

- **`game/`** : le jeu. Exemple open source [ecctrl](https://github.com/pmndrs/ecctrl) (MIT, © Erdong Chen)
  dans lequel Cosette vole devant le joueur, à sa droite, en vue à la première personne. Voir `game/MNEMO.md`.

  ```bash
  cd game && npm install && npx vite -c vite.mnemo.config.js   # http://127.0.0.1:5180
  ```

- **`mnemo3d/`** : Cosette en 3D (Blender → GLB), rig et 9 animations.
- **`mnemo/`** : module Cosette 2D (React), avec playground, tests, voix française hors ligne. Version légère.
- **`art-src/`, `scripts/`** : sources graphiques et chaîne de fabrication des images.
