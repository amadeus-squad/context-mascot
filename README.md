# Cosette — Mascotte contextuelle 3D (`context-mascot`)

Projet développé par l’équipe **Amadeus** dans le cadre de la **20ᵉ édition de la Nuit de l’Info 2026**, en réponse au défi **« Faire revenir une mascotte d’antan »** proposé par le **CESI Arras**.

- **Application déployée (testable directement dans le navigateur, sans installation) :** https://amadeus-archive-2046.web.app/
- **Visionneuse 3D dédiée à Cosette :** https://amadeus-archive-2046.web.app/src/cosette/viewer.html
- **Dépôt de l’application nationale intégrant Cosette :** https://github.com/amadeus-squad/defi-principal

---

## Défi CESI — Mascotte

### 1. Concept de la mascotte

**Cosette, gardienne des souvenirs**, est une mascotte 3D entièrement originale créée pour le musée d’archives de 2046 de l’équipe Amadeus (aucune reprise de personnage sous droits d’auteur).

- **Identité cohérente :** petite gardienne lumineuse en rendu *toon* 3D (`mnemo.glb`, 9 animations sur mesure réalisées sous Blender : `appear`, `idle`, `talk`, `think`, `point`, `celebrate`, `sleep`, `wake`, `disappear`), dont l’éclat augmente au fil des souvenirs restaurés.
- **Aide utile et jamais intrusive :** elle guide le visiteur étape par étape dans les scènes 3D et les salles d’archives, suit délicatement le pointeur, propose une voix française naturelle à la demande (**Écouter Cosette**) et laisse à l’utilisateur un contrôle complet sur sa présence.

### 2. Situations déclenchantes & scénario de test rapide (3 min pour le jury)

Ouvrir directement **https://amadeus-archive-2046.web.app/** dans un navigateur :

| # | Situation déclenchante | Comment la reproduire rapidement | Réaction observée de Cosette |
|---|---|---|---|
| **1** | **Arrivée sur la page d’accueil** | Ouvrir https://amadeus-archive-2046.web.app/ | Cosette apparaît (`appear`, `talk`), présente son rôle et indique l’action principale (*« Plonger dans le musée »*), avec lecture vocale naturelle à la demande (**Écouter Cosette**). |
| **2** | **Portail & parcours interactif 2046 (4 sous-étapes)** | Cliquer sur **« Plonger dans le musée »**, puis **« Explorer »**, puis enchaîner **« Interagir »**, **« Passer »**, **« Continuer »**, **« Accéder aux archives »** | Cosette change d’animation (`point`, `think`, `talk`) et adapte sa consigne précise à l’état réel de la scène à chaque étape. |
| **3** | **Carte, salle d’archives & restauration d’un souvenir** | Choisir une salle sur la carte, ouvrir une archive, lire ses chapitres puis cliquer sur **« Restaurer le souvenir »** | Cosette célèbre la réussite (`celebrate`), renforce son éclat lumineux et guide vers une autre archive ou vers la fin de visite. |
| **4** | **Inactivité prolongée** | Ouvrir **Réglages**, choisir le niveau **Bavarde** et rester inactif ~15 secondes sans cliquer ni taper | Cosette ajoute automatiquement un rappel bienveillant ; toute interaction clavier ou souris réinitialise le minuteur. |
| **5** | **Mode dégradé / sans WebGL ou mode texte** | Passer en mode texte (ou désactiver WebGL) | Le canvas 3D se masque proprement via une *ErrorBoundary* sans aucune erreur ; Cosette reste entièrement lisible et interactive en texte. |
| **6** | **Retour en 2026 & fin de visite** | Cliquer sur **« Terminer la visite »** puis **« Arriver en 2026 »** | Cosette accompagne la transition (`sleep`, `wake`, `talk`) puis salue le visiteur (`celebrate`, `disappear`). |

### 3. Contrôle utilisateur, mémorisation (`localStorage`) et Bonus « Mode Clippy »

Tous les réglages sont accessibles directement depuis le bandeau de Cosette :

1. **Réduire / Rappeler (`Réduire` → `Afficher Cosette`) :** replie Cosette dans un bouton compact en bas à droite et coupe immédiatement le son.
2. **Couper / Réactiver (`Taire` / `Réactiver`) :** passe Cosette en mode silencieux (`aria-pressed="true"`), coupe et masque l’audio et suspend les relances automatiques.
3. **Régler le niveau d’intrusion (`Réglages` → curseur `Fréquence`) :**
   - **`Discrète`** : masque les consignes derrière un bouton *« Afficher l’indice »* et désactive les relances d’inactivité.
   - **`Équilibrée`** *(par défaut)* : affiche l’aide contextuelle de l’étape de manière sobre.
   - **`Bavarde`** : affiche l’aide contextuelle et ajoute un rappel bienveillant après 15 s d’inactivité.
4. **Bonus — `Mode Clippy (insistant)` :** dans **Réglages**, activer **« Mode Clippy (insistant) »**. Cosette affiche un badge *Mode Clippy*, enchaîne volontairement des relances insistantes toutes les 8 s avec une petite animation de rebond ; un bouton direct **« Calmer Cosette »** permet de revenir instantanément au mode sobre pour comparer.
5. **Vérifier la mémorisation (`localStorage`) :** chaque réglage (`minimized`, `muted`, `verbosity`, `clippy`) est sauvegardé sous la clé `cosette:preferences:v1`. **Recharger la page** conserve immédiatement l’état choisi (y compris si Cosette est réduite, coupée ou en Mode Clippy).

### 4. Accessibilité & ergonomie

- **100 % utilisable au clavier :** navigation au `Tab`, activation par `Entrée` / `Espace`, fermeture du panneau de réglages via `Échap` avec retour automatique du focus sur **Réglages**, anneaux de focus visibles (`:focus-visible`) et attributs ARIA (`role="status"`, `aria-live="polite"`, `aria-pressed`, `aria-expanded`, `aria-controls`, `aria-valuetext`).
- **Compréhensible sans le son :** toutes les interventions sont affichées en français clair ; la voix française pré-enregistrée est strictement optionnelle.
- **Respect de `prefers-reduced-motion` :** toutes les transitions, suivis de pointeur, animations d’arrivée et rebonds du mode Clippy sont désactivés lorsque l’utilisateur demande des animations réduites (côté CSS et côté rendu 3D).

---

## Organisation des dépôts

| Dossier / Dépôt | Rôle |
|---|---|
| `src/cosette/` | Composants React/TypeScript de Cosette (`JourneyCosette`, `JourneyModel`, `cosettePreferences`, `Mnemo3D`, `voice`, `journey-lines.fr.json`, styles CSS et visionneuse `viewer.html`). |
| `public/mnemo/` | Modèle 3D Draco (`mnemo.glb`) et clips vocaux français naturels (`voice/*.ogg` + fichiers de synchronisation `.json`). |
| `cosette3d/` | Sources Blender et scripts de construction/rendu 3D de Cosette. |
| `tests/` | Suite complète de tests unitaires et d’accessibilité (contrôles utilisateur, `localStorage`, mode Clippy, voix, 3D, `prefers-reduced-motion`). |
| [`amadeus-squad/defi-principal`](https://github.com/amadeus-squad/defi-principal) | Application nationale déployée en production sur https://amadeus-archive-2046.web.app/ intégrant Cosette. |
