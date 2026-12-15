// CapeSwap "Pick your heroes" (22 features, 24): the universes a new member can tap after
// signing up, and later in account settings.
//
// Plain text only: names, no logos and no pictures.
//
// To change the list: edit the names below, save, and deploy.
// - "id" of a universe must be one of the Universe options in Sharetribe Console (Build >
//   Listings > Listing fields > Universe), because "Picked for you" searches by it.
// - The universe's own name on the screen is the text HeroDrop.heroes.universe.<id>
//   (src/translations/en.json, or Console > Content > Marketplace texts). A new universe
//   needs that text too.
// - Characters: none. No real hero names anywhere a visitor can see (Brandon, 2026-12-14), so
//   each "characters" list is empty and the picker leaves its Characters part out. Characters a
//   member picked before stay saved in their account but are no longer shown or used.
const configHeroes = {
  // How many universes (and characters, if any) one member can pick in total.
  maxPicks: 6,

  universes: [
    {
      id: 'marvel',
      characters: [],
    },
    {
      id: 'dc',
      characters: [],
    },
    {
      id: 'star-wars',
      characters: [],
    },
    {
      id: 'disney',
      characters: [],
    },
    {
      id: 'pixar',
      characters: [],
    },
    {
      id: 'harry-potter',
      characters: [],
    },
  ],
};

module.exports = configHeroes;
