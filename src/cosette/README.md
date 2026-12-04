# Cosette 3D

Cosette, gardienne des souvenirs, est la mascotte du défi « Faire revenir une mascotte d'antan » (CESI Arras).
Elle a été mise au point dans le dépôt `amadeus-squad/context-mascot`, dans un monde de test emprunté (ecctrl, pmndrs).
Ce monde de test n'est pas repris ici : seule la mascotte l'est, prête à rejoindre le monde du projet principal.

## Voir Cosette seule

```sh
npm run dev
```

Ouvrir `/src/cosette/viewer.html`. Paramètres : `?clip=idle|talk|think|point|celebrate|sleep|wake|appear|disappear`,
`&progress=0.6` (lueur du cœur et de l'anneau), `&move=1` (inertie de la cape), `&reduced=1` (mouvement réduit).

## La placer dans une scène

1. Dans le `<Canvas>` R3F de la scène : `<MnemoCompanion />`. À côté du canvas : `<MnemoHud />` (bulle, voix, boutons).
2. À chaque image, donner la position du joueur : `playerBus.update(position, up, "walk", delta)`.
3. Remplir `world.ts` avec les lieux du nouveau monde : souvenirs à retrouver, lieux commentés, cachette.

## La voix

Les répliques sont des fichiers audio générés à l'avance avec la voix Qwen3-TTS de Cosette
(dépôt `context-mascot`, `scripts/build-voice-qwen.py --target game`). Aucun modèle ne tourne sur le site.
La voix s'active par l'environnement (voir `.env.example`) :

- `VITE_COSETTE_VOICE=on` : fichiers servis avec le site (`public/mnemo/voice/`) ;
- `VITE_COSETTE_VOICE_URL=https://…/` : fichiers servis ailleurs (par exemple le VPS de l'équipe).

Dans le parcours du musée, le bouton « Écouter Cosette » lit le conseil affiché et utilise les fichiers locaux par défaut. Pour masquer ce bouton, définir `VITE_COSETTE_VOICE=off` sans URL externe. Les textes sont dans `journey-lines.fr.json` et les enregistrements correspondants dans `public/mnemo/voice/journey.*.ogg`.

Le compagnon autonome reste muet sans réglage. Si un fichier ne se charge pas, le texte reste disponible.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `Mnemo3D.tsx`, `mnemoLook.ts` | modèle, 9 animations, rendu toon, contour, halos (3 draw calls) |
| `MnemoCompanion.tsx`, `useFlight.ts` | vol devant le joueur, acrobaties, réactions, souvenirs |
| `MnemoHud.tsx`, `mnemo.css` | bulle, boutons Parler / Muette / Vue, texte `aria-live` |
| `lines.ts`, `lines.fr.json`, `voice-parts.json`, `voice.ts` | répliques, émotions, voix |
| `useMnemoStore.ts`, `playerBus.ts`, `places.ts`, `world.ts` | état, position du joueur, lieux du monde |
| `public/mnemo/mnemo.glb` | Cosette 3D (Blender, Draco) ; sources dans [amadeus-squad/context-mascot](https://github.com/amadeus-squad/context-mascot/tree/main/cosette3d) |
| `public/mnemo/voice/` | voix de Cosette (Qwen3-TTS, générée à l'avance, une émotion par réplique) |
| `/draco/` | décodeur Draco de `three` (`node_modules`), servi en dev et copié dans `dist/` par `scripts/draco-decoder.js` |
