/** Everything Mnémo says (French, ≤ 140 characters, no jargon). */
export const LINES = {
  hint: "Un gardien endormi se cache près d'ici… Trouve Mnémo !",
  warm: "Tu chauffes… une petite lueur cyan, tout près.",
  hot: "Il est juste là ! Approche-toi pour le réveiller.",
  wake: "Oh ! Tu m'as trouvé… Je suis Mnémo, gardien des souvenirs. Aide-moi à les rallumer !",
  hello: "Bonjour, voyageur ! Je suis Mnémo, gardien des souvenirs. Je vole avec toi : aide-moi à les rallumer !",
  howto: "Les souvenirs sont les petites lueurs. Passe dessus, je m'occupe du reste.",
  faded: "Un souvenir éteint… Seul un gardien peut le rallumer. Trouve d'abord Mnémo !",
  got: (n: number, total: number) => `Un souvenir de retrouvé ! (${n}/${total}) Mon cœur brille un peu plus.`,
  all: "Tous les souvenirs sont revenus. Merci, voyageur ! Je n'oublierai pas.",
  nearest: (left: number, meters: number) =>
    left === 1 ? `Plus qu'un souvenir ! Il est à ${meters} m, par là.` : `Encore ${left} souvenirs. Le plus proche est à ${meters} m, par là !`,
  done: "On a tout retrouvé. Je reste avec toi, au cas où.",
  vehicle: "Une machine ! Je te suis, mais ne roule pas trop vite.",
  nap: "Je fais une petite sieste… Bouge pour me réveiller.",
  back: "Me revoilà ! Tu allais trop vite pour moi.",
  quietOn: "D'accord, je me tais. Appuie sur M pour me rendre la parole.",
  quietOff: "Me revoilà bavard !",
  who: "Je suis Mnémo : je garde les souvenirs de ce monde. Appuie sur E pour me parler.",
} as const;
