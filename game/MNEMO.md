# Cosette dans ecctrl

Version de l'exemple [ecctrl](https://github.com/pmndrs/ecctrl) (MIT, © Erdong Chen) où notre mascotte
**Cosette**, gardienne des souvenirs, se cache dans la carte puis accompagne le héros, au centre de l'écran.

## Lancer

```bash
npm install
npx vite -c vite.mnemo.config.js      # http://127.0.0.1:5180 (HTTP local, sans certificat)
```

## Le jeu

1. **Vue à la première personne** (par défaut ; **V** ou le bouton bascule en 3e personne). Le corps du héros
   est masqué en 1re personne, visible en 3e.
2. **Cosette vole avec toi** : toujours devant toi, sur ta droite (≈ 2,3 m devant, 0,85 m à droite), elle suit
   ton regard et tes déplacements. Elle plane (flottement, petit huit), penche dans les virages, et fait de
   temps en temps une acrobatie : salto arrière, vrille, tonneau. Elle se présente au début.
3. **Les souvenirs** : 5 lueurs dans la carte. Passer dessus les récupère : Cosette fait un salto et fête ça
   (`celebrate`), son cœur + son anneau s'illuminent (memoryProgress 0 → 1), le compteur avance.
4. **Parler** : **E**, bouton « Parler » ou clic sur Cosette → elle indique le souvenir le plus proche et le
   montre du bras (`point`). Immobile un moment, elle propose de l'aide ; longtemps, elle fait la sieste.
5. **Muette** : **M** ou bouton → plus de répliques spontanées (les réponses restent).
6. **Accessibilité** : textes en français, copie `aria-live`, boutons au clavier, `prefers-reduced-motion`
   respecté (pas d'acrobaties ni de flottement, poses fixes, suivi sans glissé).

Option : `FIND_MODE = true` dans `example/mnemo/useMnemoStore.ts` remet le mode « trouve Cosette » (elle dort
cachée dans la carte jusqu'à ce qu'on la trouve).

## Fichiers

- `example/mnemo/` : tout le code de Cosette — `Mnemo3D.tsx` (modèle, clips, progression, regard), `MnemoCompanion.tsx`
  (vue, placement, souvenirs, bulle), `useFlight.ts` (vol + acrobaties), `MnemoHud.tsx`, `useMnemoStore.ts`, `lines.ts`, `playerBus.ts`, `mnemo.css`.
- `public/mnemo/mnemo.glb` : Cosette 3D (Blender, Draco, 387 Ko, 9 clips) ; `public/draco/` : décodeur Draco
  local (copié de `three/examples`, pas de CDN).
- Upstream touché (3 lignes d'appel) : `example/EcctrlWrapper.tsx` (position du héros → `playerBus`),
  `example/Experience.tsx` (`<MnemoCompanion />`), `example/index.tsx` (`<MnemoHud />`).
- `vite.mnemo.config.js`, `tsconfig.mnemo.json` (TypeScript strict sur `example/mnemo`).
- `mnemo-tests/play_mnemo.py` : test Playwright qui joue la partie (1re personne, placement devant/à droite,
  acrobaties, souvenir, parler, vue 3e personne, muet, mouvement réduit). `mnemo-tests/media/` : parties enregistrées.

```bash
npx tsc -p tsconfig.mnemo.json
python -I mnemo-tests/play_mnemo.py http://127.0.0.1:5180 /tmp/mnemo-play
```
