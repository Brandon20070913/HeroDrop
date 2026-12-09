// CapeSwap search settings (the "50 fixes" job): what an empty search suggests (#3), and
// nicknames and small typos (#17).
//
// HOW TO EDIT: change a value, save the file. On your own computer the page updates by itself;
// the online site needs a new deploy. Names people read are in src/translations/en.json.

const configCapeSwapSearch = {
  // WHEN A SEARCH FINDS NOTHING (fix #3): up to `maxSuggestions` searches to try instead.
  // First the same words without the filters (when the search had words and filters), then
  // these, in this order. Only searches that find something are shown: the site's server counts
  // them, at most once an hour. Each `id` picks its name in en.json:
  // "HeroDrop.noResults.suggestion.<id>". `link` is the part of a search page address from "/s"
  // on, as in config/configMegaMenu.js.
  maxSuggestions: 3,
  noResultsSuggestions: [
    { id: 'newListings', link: '/s?sort=createdAt' },
    { id: 'comics', link: '/s?pub_categoryLevel1=comics' },
    { id: 'actionFigures', link: '/s?pub_categoryLevel1=action-figures' },
    { id: 'statues', link: '/s?pub_categoryLevel1=statues' },
    { id: 'legoSets', link: '/s?pub_categoryLevel1=lego-sets' },
    { id: 'tradingCards', link: '/s?pub_categoryLevel1=trading-cards' },
    { id: 'vinylFigures', link: '/s?pub_categoryLevel1=vinyl-figures' },
  ],

  // NICKNAMES (fix #17): a search with a word or phrase on the left also looks for the words on
  // the right. The search finds listings with ANY of the words, so this only adds results.
  // Write the left side in small letters. Add as many as you like.
  nicknames: {
    spidey: 'spider-man',
    spiderman: 'spider-man',
    webhead: 'spider-man',
    'peter parker': 'spider-man',
    cap: 'captain america',
    'steve rogers': 'captain america',
    bats: 'batman',
    'bruce wayne': 'batman',
    'dark knight': 'batman',
    supes: 'superman',
    'clark kent': 'superman',
    'kal-el': 'superman',
    'man of steel': 'superman',
    mando: 'mandalorian',
    'din djarin': 'mandalorian',
    grogu: 'baby yoda',
    'baby yoda': 'grogu',
    hogwarts: 'harry potter',
    'boy who lived': 'harry potter',
    wolvie: 'wolverine',
    logan: 'wolverine',
    shellhead: 'iron man',
    ironman: 'iron man',
    'tony stark': 'iron man',
    antman: 'ant-man',
    xmen: 'x-men',
    gotg: 'guardians of the galaxy',
    jla: 'justice league',
    'diana prince': 'wonder woman',
    starwars: 'star wars',
    harrypotter: 'harry potter',
    mcu: 'marvel',
    legos: 'lego',
    funkos: 'funko',
    pops: 'funko pop',
  },

  // SMALL TYPOS (fix #17): Sharetribe's search has no typo setting, so the site corrects typos
  // of these words itself (and of the universes in Console and the nicknames above): one wrong,
  // missing or extra letter in a word of 5 or 6 letters, two in a longer word. "Marvl" also
  // looks for "marvel". Words of 4 letters or fewer are left alone ("logo" is not "lego").
  typoWords: [
    'batman',
    'superman',
    'spider-man',
    'wolverine',
    'avengers',
    'x-men',
    'deadpool',
    'venom',
    'joker',
    'harley',
    'quinn',
    'wonder',
    'woman',
    'aquaman',
    'flash',
    'hulk',
    'thor',
    'loki',
    'thanos',
    'groot',
    'captain',
    'america',
    'iron',
    'guardians',
    'galaxy',
    'justice',
    'league',
    'mandalorian',
    'grogu',
    'yoda',
    'vader',
    'skywalker',
    'stormtrooper',
    'lightsaber',
    'hogwarts',
    'potter',
    'wizard',
    'lego',
    'funko',
    'comic',
    'comics',
    'figure',
    'figures',
    'statue',
    'statues',
    'graded',
    'sealed',
    'vintage',
    'signed',
  ],
};

module.exports = configCapeSwapSearch;
