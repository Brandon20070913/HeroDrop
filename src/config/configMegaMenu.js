// CapeSwap shop bar menus: the big panel that drops down when you rest the mouse on an item of
// the white shop bar (New listings, Comics, Action figures and so on). On phones the same links
// are in the slide-out menu, where each item opens like a drawer.
//
// WHERE THINGS ARE
// - The WORDS (headings, link names, the promo card's headline, line and button) are in
//   src/translations/en.json, in the lines whose name starts with "HeroDrop.megaMenu.".
//   Each menu's words start with "HeroDrop.megaMenu.<the menu's id>.", for example
//   "HeroDrop.megaMenu.comics.hot.absoluteBatman": "Absolute Batman".
// - Everything else is in this file: which bar item opens which menu, the links, the universe
//   chips and the promo card's button and picture.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// WHICH BAR ITEM OPENS A MENU
// The bar items are the links in Console (Build > Content > Top bar). An item opens the menu
// whose `barLink` matches it: the same link text (capitals do not matter) or, if no menu has
// that text, the same address.
// A bar item with no matching menu is a plain link, as before. A menu with no matching bar
// item is not shown anywhere: Deals and Universes are ready here and show up as soon as a Top
// bar link called "Deals" or "Universes" is added in Console.
//
// LINKS
//   id        a short name, used once in its menu. It picks the words in en.json:
//             "HeroDrop.megaMenu.<menu id>.<column id>.<link id>".
//             A link without words in en.json is left out.
//   link      the page it opens: the part of the address after the site name, for example
//             "/s?pub_categoryLevel1=comics&pub_condition=graded". Search addresses use the same
//             form as the search page: open the search page, pick the filters you want, and copy
//             the part of the address from "/s" on.
//   keywords  instead of a full link: a keyword search, inside the menu's own category (its
//             `shopAllLink`). Use it for things the filters cannot find yet, such as a scale,
//             a maker or a comic title. With both `link` and `keywords`, the words are searched
//             inside that link's filters.
//
// THE CHANGE EVERY MONTH: the "Hot right now" lists are the `hot` columns below. To swap a link,
// change its `keywords` (or `link`) here and its name in en.json. Keep at most 8 links a column.
//
// UNIVERSE CHIPS: the row "Shop by universe:" at the bottom of a menu. Each name is the ID of an
// option of the "Universe" listing field in Console. A chip opens the menu's category filtered to
// that universe. Leave the list empty ([]) for no row.
//
// THE PROMO CARD (on the right of the panel; not on phones)
//   buttonLink  the page the dark button opens. 'premium' means the Premium page.
//   image       optional picture, for example '/static/mega-menu/comics.jpg' (put the file in
//               public/static/mega-menu/). About 480 x 480 pixels. Never publisher or studio
//               logos, or pictures of known characters.
//               Empty (''): the newest listing of the menu's category with a photo is shown,
//               with its price. With no such listing, the menu's emoji is shown instead.
//   needs       optional: 'premium' shows this card only while Premium is on
//               (configHeroDropPremium.js); 'grandOpening' only while the grand opening offer
//               is on (heroDropPromo.js). While it is off, `promoWhenOff` is shown instead.
//
// THE ORDER of the menus here does not matter: the bar's order is set in Console.

// The search page's price filter goes up to this many dollars (Console > Listings > Listing search)
const PRICE_TOP = 10000;

const categoryLink = id => `/s?pub_categoryLevel1=${id}`;
const lotsLink = '/s?pub_categoryLevel1=bundles-lots';

const ALL_UNIVERSES = [
  'marvel',
  'dc',
  'star-wars',
  'disney',
  'pixar',
  'harry-potter',
  'image',
  'dark-horse',
  'indie',
];

const configMegaMenu = {
  // false switches every menu off: the bar's items are plain links again, and the phone menu's
  // items are plain links too
  enabled: true,

  // How long the mouse rests on a bar item before its menu opens, and how long a menu stays
  // open after the mouse leaves it, in thousandths of a second
  openDelayMs: 120,
  closeDelayMs: 200,

  menus: [
    // ===== NEW LISTINGS =====
    {
      id: 'newListings',
      barLink: { text: 'New listings', address: '/s' },
      emoji: '✨',
      shopAllLink: '/s?sort=createdAt',
      columns: [
        {
          id: 'top',
          links: [
            // The search cannot pick "today" only: this is every listing, the newest first
            { id: 'justListed', link: '/s?sort=createdAt' },
            { id: 'comics', link: '/s?pub_categoryLevel1=comics&sort=createdAt' },
            { id: 'actionFigures', link: '/s?pub_categoryLevel1=action-figures&sort=createdAt' },
            { id: 'statues', link: '/s?pub_categoryLevel1=statues&sort=createdAt' },
            { id: 'tradingCards', link: '/s?pub_categoryLevel1=trading-cards&sort=createdAt' },
            { id: 'legoSets', link: '/s?pub_categoryLevel1=lego-sets&sort=createdAt' },
            { id: 'vinylFigures', link: '/s?pub_categoryLevel1=vinyl-figures&sort=createdAt' },
            { id: 'apparel', link: '/s?pub_categoryLevel1=apparel&sort=createdAt' },
          ],
        },
        {
          id: 'hot',
          links: [
            {
              id: 'gradedComics',
              link: '/s?pub_categoryLevel1=comics&pub_condition=graded&sort=createdAt',
            },
            { id: 'sealedInBox', link: '/s?pub_box=sealed&sort=createdAt' },
            { id: 'under50', link: '/s?price=0,50&sort=createdAt' },
            { id: 'over500', link: `/s?price=500,${PRICE_TOP}&sort=createdAt` },
          ],
        },
      ],
      universes: ALL_UNIVERSES,
      promo: { id: 'promo', needs: 'premium', buttonLink: 'premium', image: '' },
      promoWhenOff: { id: 'promoFresh', buttonLink: '/s?sort=createdAt', image: '' },
    },

    // ===== DEALS (shows once a Top bar link called "Deals" is added in Console) =====
    {
      id: 'deals',
      barLink: { text: 'Deals' },
      emoji: '🏷️',
      shopAllLink: '/s?sort=-price',
      columns: [
        {
          id: 'shop',
          links: [
            { id: 'under25', link: '/s?price=0,25' },
            { id: 'under50', link: '/s?price=0,50' },
            { id: 'under100', link: '/s?price=0,100' },
            { id: 'bundles', link: lotsLink },
            { id: 'openBox', link: '/s?pub_box=opened,no-box' },
          ],
        },
        {
          // Each category, the lowest price first
          id: 'byType',
          links: [
            { id: 'comics', link: '/s?pub_categoryLevel1=comics&sort=-price' },
            { id: 'figures', link: '/s?pub_categoryLevel1=action-figures&sort=-price' },
            { id: 'statues', link: '/s?pub_categoryLevel1=statues&sort=-price' },
            { id: 'cards', link: '/s?pub_categoryLevel1=trading-cards&sort=-price' },
            { id: 'lego', link: '/s?pub_categoryLevel1=lego-sets&sort=-price' },
            { id: 'vinyl', link: '/s?pub_categoryLevel1=vinyl-figures&sort=-price' },
          ],
        },
      ],
      universes: [],
      // The search page: the grand opening has no page of its own yet
      promo: { id: 'promo', needs: 'grandOpening', buttonLink: '/s', image: '' },
      promoWhenOff: { id: 'promoLess', buttonLink: '/s?sort=-price', image: '' },
    },

    // ===== COMICS =====
    {
      id: 'comics',
      barLink: { text: 'Comics', address: categoryLink('comics') },
      emoji: '📚',
      shopAllLink: categoryLink('comics'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'keyIssues', keywords: 'key issue' },
            { id: 'graded', link: '/s?pub_categoryLevel1=comics&pub_condition=graded' },
            { id: 'modernAge', keywords: 'modern age' },
            { id: 'bronzeSilver', keywords: 'bronze silver age' },
            { id: 'goldenAge', keywords: 'golden age' },
            { id: 'collected', keywords: 'trade paperback hardcover' },
            { id: 'variants', keywords: 'variant cover' },
            { id: 'lots', link: lotsLink, keywords: 'comics' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'absoluteBatman', keywords: 'Absolute Batman' },
            { id: 'supermanSpiderMan', keywords: 'Superman Spider-Man' },
            { id: 'midnightSpiderMan', keywords: 'Midnight Spider-Man' },
            { id: 'midnightXMen', keywords: 'Midnight X-Men' },
            { id: 'absoluteCatwoman', keywords: 'Absolute Catwoman' },
            { id: 'absoluteSuperman', keywords: 'Absolute Superman' },
            { id: 'absoluteWonderWoman', keywords: 'Absolute Wonder Woman' },
            { id: 'daredevil2026', keywords: 'Daredevil 2026' },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'image', 'dark-horse', 'indie', 'star-wars', 'disney'],
      promo: { id: 'promo', buttonLink: categoryLink('comics'), image: '' },
    },

    // ===== ACTION FIGURES =====
    {
      id: 'actionFigures',
      barLink: { text: 'Action figures', address: categoryLink('action-figures') },
      emoji: '🦸',
      shopAllLink: categoryLink('action-figures'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'sixInch', keywords: '6 inch' },
            { id: 'sixthScale', keywords: 'sixth scale' },
            { id: 'twelveInch', keywords: '12 inch' },
            { id: 'threeSeventyFive', keywords: '3.75 inch' },
            { id: 'vintage', keywords: 'vintage' },
            { id: 'sealed', link: '/s?pub_categoryLevel1=action-figures&pub_box=sealed' },
            { id: 'loose', link: '/s?pub_categoryLevel1=action-figures&pub_box=opened,no-box' },
            { id: 'lots', link: lotsLink, keywords: 'figures' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'marvelLegends', keywords: 'Marvel Legends' },
            { id: 'dcMultiverse', keywords: 'DC Multiverse' },
            { id: 'blackSeries', keywords: 'Black Series' },
            { id: 'vintageCollection', keywords: 'Vintage Collection' },
            { id: 'hotToys', keywords: 'Hot Toys' },
            { id: 'mafex', keywords: 'Mafex' },
            { id: 'figuarts', keywords: 'Figuarts' },
            { id: 'mcfarlane', keywords: 'McFarlane' },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'disney', 'pixar', 'harry-potter', 'image'],
      promo: { id: 'promo', buttonLink: categoryLink('action-figures'), image: '' },
    },

    // ===== STATUES =====
    {
      id: 'statues',
      barLink: { text: 'Statues', address: categoryLink('statues') },
      emoji: '🗿',
      shopAllLink: categoryLink('statues'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'premiumFormat', keywords: 'premium format' },
            { id: 'sixthTenth', keywords: '1/6 1/10 scale' },
            { id: 'busts', keywords: 'bust' },
            { id: 'dioramas', keywords: 'diorama' },
            { id: 'mini', keywords: 'mini statue' },
            { id: 'numbered', keywords: 'numbered edition' },
            { id: 'exclusive', keywords: 'exclusive edition' },
            { id: 'under200', link: '/s?pub_categoryLevel1=statues&price=0,200' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'sideshow', keywords: 'Sideshow' },
            { id: 'ironStudios', keywords: 'Iron Studios' },
            { id: 'prime1', keywords: 'Prime 1' },
            { id: 'xmStudios', keywords: 'XM Studios' },
            { id: 'queenStudios', keywords: 'Queen Studios' },
            { id: 'artfx', keywords: 'Kotobukiya ARTFX' },
            { id: 'diamondSelect', keywords: 'Diamond Select Gallery' },
            { id: 'weta', keywords: 'Weta' },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'disney', 'harry-potter'],
      promo: { id: 'promo', buttonLink: categoryLink('statues'), image: '' },
    },

    // ===== TRADING CARDS =====
    {
      id: 'tradingCards',
      barLink: { text: 'Trading cards', address: categoryLink('trading-cards') },
      emoji: '🃏',
      shopAllLink: categoryLink('trading-cards'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'graded', link: '/s?pub_categoryLevel1=trading-cards&pub_condition=graded' },
            // Not graded, and out of the pack
            { id: 'raw', link: '/s?pub_categoryLevel1=trading-cards&pub_condition=like-new,good' },
            { id: 'sealed', link: '/s?pub_categoryLevel1=trading-cards&pub_box=sealed' },
            { id: 'chase', keywords: 'chase parallel' },
            { id: 'autographed', keywords: 'autograph' },
            { id: 'sketch', keywords: 'sketch card' },
            { id: 'lots', link: lotsLink, keywords: 'cards' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'lorcana', keywords: 'Lorcana' },
            { id: 'starWarsUnlimited', keywords: 'Star Wars Unlimited' },
            { id: 'mtgMarvel', keywords: 'Magic Gathering Marvel' },
            { id: 'masterpieces', keywords: 'Marvel Masterpieces' },
            { id: 'toppsChrome', keywords: 'Topps Chrome Star Wars' },
            { id: 'upperDeck', keywords: 'Upper Deck Marvel' },
            { id: 'dcCards', link: '/s?pub_categoryLevel1=trading-cards&pub_universe=dc' },
            {
              id: 'harryPotterCards',
              link: '/s?pub_categoryLevel1=trading-cards&pub_universe=harry-potter',
            },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'disney', 'harry-potter'],
      promo: { id: 'promo', buttonLink: categoryLink('trading-cards'), image: '' },
    },

    // ===== VINYL FIGURES =====
    {
      id: 'vinylFigures',
      barLink: { text: 'Vinyl figures', address: categoryLink('vinyl-figures') },
      emoji: '🧸',
      shopAllLink: categoryLink('vinyl-figures'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'funkoPop', keywords: 'Funko Pop' },
            { id: 'convention', keywords: 'convention exclusive' },
            { id: 'chase', keywords: 'chase' },
            { id: 'glowFlocked', keywords: 'glow flocked' },
            { id: 'jumbo', keywords: '10 inch jumbo' },
            { id: 'ridesMoments', keywords: 'Pop Rides Moments' },
            { id: 'mini', keywords: 'mini vinyl' },
            { id: 'lots', link: lotsLink, keywords: 'vinyl' },
          ],
        },
        {
          id: 'hot',
          links: [
            // Each universe's Pops: the universe filter and the word "Pop"
            {
              id: 'marvel',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=marvel',
              keywords: 'Pop',
            },
            {
              id: 'dc',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=dc',
              keywords: 'Pop',
            },
            {
              id: 'starWars',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=star-wars',
              keywords: 'Pop',
            },
            {
              id: 'disney',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=disney',
              keywords: 'Pop',
            },
            {
              id: 'pixar',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=pixar',
              keywords: 'Pop',
            },
            {
              id: 'harryPotter',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_universe=harry-potter',
              keywords: 'Pop',
            },
            { id: 'vaulted', keywords: 'vaulted' },
            { id: 'signed', keywords: 'signed' },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'disney', 'pixar', 'harry-potter'],
      promo: { id: 'promo', buttonLink: categoryLink('vinyl-figures'), image: '' },
    },

    // ===== LEGO SETS =====
    {
      id: 'legoSets',
      barLink: { text: 'LEGO sets', address: categoryLink('lego-sets') },
      emoji: '🧱',
      shopAllLink: categoryLink('lego-sets'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'sealed', link: '/s?pub_categoryLevel1=lego-sets&pub_box=sealed' },
            { id: 'retired', keywords: 'retired' },
            { id: 'builtWithBox', link: '/s?pub_categoryLevel1=lego-sets&pub_box=opened' },
            { id: 'minifigures', keywords: 'minifigure' },
            { id: 'minifigureLots', link: lotsLink, keywords: 'minifigures' },
            { id: 'ucs', keywords: 'Ultimate Collector Series' },
            { id: 'polybags', keywords: 'polybag' },
            { id: 'bulk', link: lotsLink, keywords: 'LEGO bricks' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'starWars', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=star-wars' },
            { id: 'marvel', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=marvel' },
            { id: 'batman', keywords: 'Batman' },
            { id: 'dc', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=dc' },
            {
              id: 'harryPotter',
              link: '/s?pub_categoryLevel1=lego-sets&pub_universe=harry-potter',
            },
            { id: 'disney', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=disney' },
            { id: 'icons', keywords: 'Icons' },
            { id: 'hogwartsCastle', keywords: 'Hogwarts Castle' },
          ],
        },
      ],
      universes: ['star-wars', 'marvel', 'dc', 'harry-potter', 'disney', 'pixar'],
      promo: { id: 'promo', buttonLink: categoryLink('lego-sets'), image: '' },
    },

    // ===== APPAREL =====
    {
      id: 'apparel',
      barLink: { text: 'Apparel', address: categoryLink('apparel') },
      emoji: '👕',
      shopAllLink: categoryLink('apparel'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'tShirts', keywords: 't-shirt' },
            { id: 'hoodies', keywords: 'hoodie jacket' },
            { id: 'hats', keywords: 'hat' },
            { id: 'bags', keywords: 'bag backpack' },
            { id: 'pins', keywords: 'pin patch' },
            { id: 'jewelry', keywords: 'jewelry' },
            { id: 'socks', keywords: 'socks' },
            { id: 'vintageTees', keywords: 'vintage tee' },
          ],
        },
        {
          id: 'hot',
          links: [
            {
              id: 'marvelTees',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=marvel',
              keywords: 'tee',
            },
            {
              id: 'dcHoodies',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=dc',
              keywords: 'hoodie',
            },
            {
              id: 'starWarsJackets',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=star-wars',
              keywords: 'jacket',
            },
            { id: 'houseScarves', keywords: 'house scarf' },
            { id: 'mickeyEars', keywords: 'Mickey ears' },
            { id: 'loungefly', keywords: 'Loungefly' },
            { id: 'convention', keywords: 'convention exclusive' },
            { id: 'nineties', keywords: '90s vintage' },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'disney', 'pixar', 'harry-potter'],
      promo: { id: 'promo', buttonLink: categoryLink('apparel'), image: '' },
    },

    // ===== COSPLAY AND PROPS =====
    {
      id: 'cosplayProps',
      barLink: { text: 'Cosplay and props', address: categoryLink('cosplay-props') },
      emoji: '🎭',
      shopAllLink: categoryLink('cosplay-props'),
      columns: [
        {
          id: 'top',
          links: [
            { id: 'replicas', keywords: 'prop replica' },
            { id: 'helmets', keywords: 'helmet mask' },
            { id: 'costumes', keywords: 'costume' },
            { id: 'armor', keywords: 'armor' },
            { id: 'wands', keywords: 'wand' },
            { id: 'lightsabers', keywords: 'lightsaber' },
            { id: 'shields', keywords: 'shield' },
            { id: 'wigs', keywords: 'wig' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'capShield', keywords: 'Captain America shield' },
            { id: 'mandoHelmet', keywords: 'Mandalorian helmet' },
            { id: 'gauntlet', keywords: 'Infinity Gauntlet' },
            { id: 'ironManHelmet', keywords: 'Iron Man helmet' },
            { id: 'batmanCowl', keywords: 'Batman cowl' },
            { id: 'stormtrooper', keywords: 'Stormtrooper armor' },
            {
              id: 'hpWands',
              link: '/s?pub_categoryLevel1=cosplay-props&pub_universe=harry-potter',
              keywords: 'wand',
            },
            { id: 'galaxysEdge', keywords: "Galaxy's Edge lightsaber" },
          ],
        },
      ],
      universes: ['marvel', 'dc', 'star-wars', 'harry-potter', 'disney'],
      promo: { id: 'promo', buttonLink: categoryLink('cosplay-props'), image: '' },
    },

    // ===== BUNDLES AND LOTS (added by Claude: it is on the live bar) =====
    {
      id: 'bundles',
      barLink: { text: 'Bundles and lots', address: lotsLink },
      emoji: '📦',
      shopAllLink: lotsLink,
      columns: [
        {
          id: 'top',
          links: [
            { id: 'comics', keywords: 'comics' },
            { id: 'figures', keywords: 'figures' },
            { id: 'cards', keywords: 'cards' },
            { id: 'lego', keywords: 'LEGO' },
            { id: 'vinyl', keywords: 'vinyl' },
            { id: 'apparel', keywords: 'shirts' },
            { id: 'sealed', link: '/s?pub_categoryLevel1=bundles-lots&pub_box=sealed' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'runs', keywords: 'run' },
            { id: 'starter', keywords: 'starter collection' },
            { id: 'graded', link: '/s?pub_categoryLevel1=bundles-lots&pub_condition=graded' },
            { id: 'likeNew', link: '/s?pub_categoryLevel1=bundles-lots&pub_condition=like-new' },
            { id: 'under50', link: '/s?pub_categoryLevel1=bundles-lots&price=0,50' },
            { id: 'under100', link: '/s?pub_categoryLevel1=bundles-lots&price=0,100' },
          ],
        },
      ],
      universes: ALL_UNIVERSES,
      promo: { id: 'promo', buttonLink: lotsLink, image: '' },
    },

    // ===== UNIVERSES (shows once a Top bar link called "Universes" is added in Console) =====
    // A different layout: on the left the colored universe tiles of the home page. They come
    // from the same list (universeTiles in configHeroDrop.js), so a universe added there shows
    // here too. Then one column of links and the promo card. No chip row.
    {
      id: 'universes',
      layout: 'universes',
      barLink: { text: 'Universes' },
      emoji: '🌌',
      // This menu has one column, so it may hold 9 links (the others: 8)
      maxLinksPerColumn: 9,
      shopAllLink: '/s',
      columns: [
        {
          id: 'teams',
          links: [
            { id: 'avengers', link: '/s?pub_universe=marvel', keywords: 'Avengers' },
            { id: 'xMen', link: '/s?pub_universe=marvel', keywords: 'X-Men' },
            { id: 'spiderVerse', link: '/s?pub_universe=marvel', keywords: 'Spider-Man' },
            {
              id: 'guardians',
              link: '/s?pub_universe=marvel',
              keywords: 'Guardians of the Galaxy',
            },
            { id: 'justiceLeague', link: '/s?pub_universe=dc', keywords: 'Justice League' },
            { id: 'gotham', link: '/s?pub_universe=dc', keywords: 'Gotham Batman' },
            { id: 'mandalorian', link: '/s?pub_universe=star-wars', keywords: 'Mandalorian' },
            { id: 'hogwarts', link: '/s?pub_universe=harry-potter', keywords: 'Hogwarts' },
            { id: 'toyStory', link: '/s?pub_universe=pixar', keywords: 'Toy Story' },
          ],
        },
      ],
      universes: [],
      promo: { id: 'promo', buttonLink: '/s', image: '' },
    },
  ],
};

export default configMegaMenu;
