// CapeSwap search settings (the "50 fixes" job): what an empty search suggests (#3).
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
};

module.exports = configCapeSwapSearch;
