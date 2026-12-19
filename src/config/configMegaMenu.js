// CapeSwap shop bar menus: the big panel that drops down when you rest the mouse on an item of
// the white shop bar (New listings, Comics, Action figures and so on). On phones the same links
// are in the slide-out menu, where each item opens like a drawer.
//
// WHERE THINGS ARE
// - The WORDS (headings, link names, the promo card's headline, line and button) are in
//   src/translations/en.json, in the lines whose name starts with "HeroDrop.megaMenu.".
//   Each menu's words start with "HeroDrop.megaMenu.<the menu's id>.", for example
//   "HeroDrop.megaMenu.comics.hot.firstAppearances": "First appearances".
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
//             "/s?pub_categoryLevel1=comics&pub_box=sealed". Search addresses use the same
//             form as the search page: open the search page, pick the filters you want, and copy
//             the part of the address from "/s" on.
//   keywords  instead of a full link: a keyword search, inside the menu's own category (its
//             `shopAllLink`). Use it for things no filter can find, such as a maker, a line or
//             a comic title. With both `link` and `keywords`, the words are searched inside
//             that link's filters.
//
// FILTERS OF THE LISTING FIELDS ADDED IN CONSOLE (Part 15 of the Console steps, 2026-12-07)
// Many links use them, for example "pub_comicEra=golden": the listing field's ID, "=", then the
// option's ID, exactly as in Console. They find only listings whose seller picked that answer.
// If an ID changes in Console, change it here too.
//   - A "Select one" field may take several options; any of them matches:
//     "pub_comicEra=bronze,silver".
//   - A "Select multiple" field takes "has_any:" and ONE option: "pub_editionType=has_any:signed".
//     With two or more, the search page turns the link into "has all of them" as soon as the
//     shopper touches another filter. That is why "Glow & flocked" still uses keywords.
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

import trust from './configCapeSwapTrust';
import launchBasics from './configLaunchBasics';

// The search page's price filter goes up to this many dollars (Console > Listings > Listing search)
export const PRICE_TOP = 10000;

const categoryLink = id => `/s?pub_categoryLevel1=${id}`;

// CapeSwap trust rebuild (2-1): with the five grades on, a professionally graded item is one
// with a grading company (Console field "Grading company"), not the old condition "Graded".
// "Raw singles" (not graded, out of the pack) can't be told apart by a search any more, so
// that link is left out while the five grades are on.
// Launch basics Build 2: Beckett and SGC are Console options too (added 2026-12-14), so the
// link finds them whether Build 2 is on or off.
const fiveGradesOn = trust.switches.fiveGrades === true;
const gradedCompanies = [
  ...trust.gradingCompanies,
  ...launchBasics.certCheck.addedCompanies.filter(id => !trust.gradingCompanies.includes(id)),
];
const GRADED = fiveGradesOn
  ? `pub_gradingCompany=${gradedCompanies.join(',')}`
  : 'pub_condition=graded';
const rawCardsMaybe = fiveGradesOn
  ? []
  : [
      // Not graded, and out of the pack
      { id: 'raw', link: '/s?pub_categoryLevel1=trading-cards&pub_condition=like-new,good' },
    ];
const lotsLink = '/s?pub_categoryLevel1=bundles-lots';
// Bundles and lots with this answer to "What's in the lot" (an option of the lotContents field)
const lotsWith = option => `${lotsLink}&pub_lotContents=has_any:${option}`;
// The Funko Pop! answers of the "Vinyl type" field: standard, 10 inch or jumbo, Rides, Moments
// or deluxe
const funkoPops = 'pub_vinylType=pop,jumbo,rides-moments';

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
              link: `/s?pub_categoryLevel1=comics&${GRADED}&sort=createdAt`,
            },
            { id: 'sealedInBox', link: '/s?pub_box=sealed&sort=createdAt' },
            { id: 'under50', link: '/s?price=0,50&sort=createdAt' },
            { id: 'over500', link: `/s?price=500,${PRICE_TOP}&sort=createdAt` },
          ],
        },
      ],
      universes: ALL_UNIVERSES,
      // User friction Q8: "promoPremium" names the badge and the picks shelf. Back to "promo"
      // ("a first look at new listings") once configHeroDropPremium.js firstLookEmailOn is on.
      promo: { id: 'promoPremium', needs: 'premium', buttonLink: 'premium', image: '' },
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
            {
              id: 'keyIssues',
              link: '/s?pub_categoryLevel1=comics&pub_comicFeatures=has_any:key-issue',
            },
            { id: 'graded', link: `/s?pub_categoryLevel1=comics&${GRADED}` },
            { id: 'modernAge', link: '/s?pub_categoryLevel1=comics&pub_comicEra=modern' },
            { id: 'bronzeSilver', link: '/s?pub_categoryLevel1=comics&pub_comicEra=bronze,silver' },
            { id: 'goldenAge', link: '/s?pub_categoryLevel1=comics&pub_comicEra=golden' },
            // An omnibus is a hardcover too
            {
              id: 'collected',
              link:
                '/s?pub_categoryLevel1=comics&pub_comicFormat=trade-paperback,hardcover,omnibus',
            },
            {
              id: 'variants',
              link: '/s?pub_categoryLevel1=comics&pub_comicFeatures=has_any:variant-cover',
            },
            { id: 'lots', link: lotsWith('comics') },
          ],
        },
        {
          id: 'hot',
          links: [
            // No hero names in these links (Brandon, 2026-12-14): filters only
            {
              id: 'firstAppearances',
              link: '/s?pub_categoryLevel1=comics&pub_comicFeatures=has_any:first-appearance',
            },
            {
              id: 'signedComics',
              link: '/s?pub_categoryLevel1=comics&pub_comicFeatures=has_any:signed',
            },
            {
              id: 'gradedKeyIssues',
              link: `/s?pub_categoryLevel1=comics&${GRADED}&pub_comicFeatures=has_any:key-issue`,
            },
            { id: 'copperAge', link: '/s?pub_categoryLevel1=comics&pub_comicEra=copper' },
            {
              id: 'graphicNovels',
              link: '/s?pub_categoryLevel1=comics&pub_comicFormat=graphic-novel',
            },
            {
              id: 'marvelKeyIssues',
              link:
                '/s?pub_categoryLevel1=comics&pub_universe=marvel&pub_comicFeatures=has_any:key-issue',
            },
            {
              id: 'dcKeyIssues',
              link:
                '/s?pub_categoryLevel1=comics&pub_universe=dc&pub_comicFeatures=has_any:key-issue',
            },
            {
              id: 'starWarsKeyIssues',
              link:
                '/s?pub_categoryLevel1=comics&pub_universe=star-wars&pub_comicFeatures=has_any:key-issue',
            },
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
            { id: 'sixInch', link: '/s?pub_categoryLevel1=action-figures&pub_figureScale=6-inch' },
            {
              id: 'sixthScale',
              link: '/s?pub_categoryLevel1=action-figures&pub_figureScale=sixth-scale',
            },
            {
              id: 'twelveInch',
              link: '/s?pub_categoryLevel1=action-figures&pub_figureScale=12-inch',
            },
            {
              id: 'threeSeventyFive',
              link: '/s?pub_categoryLevel1=action-figures&pub_figureScale=3-75-inch',
            },
            { id: 'vintage', link: '/s?pub_categoryLevel1=action-figures&pub_era=vintage' },
            { id: 'sealed', link: '/s?pub_categoryLevel1=action-figures&pub_box=sealed' },
            { id: 'loose', link: '/s?pub_categoryLevel1=action-figures&pub_box=opened,no-box' },
            { id: 'lots', link: lotsWith('figures') },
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
            { id: 'premiumFormat', link: '/s?pub_categoryLevel1=statues&pub_statueScale=1-4' },
            { id: 'sixthTenth', link: '/s?pub_categoryLevel1=statues&pub_statueScale=1-6,1-10' },
            { id: 'busts', link: '/s?pub_categoryLevel1=statues&pub_statueType=bust' },
            { id: 'dioramas', link: '/s?pub_categoryLevel1=statues&pub_statueType=diorama' },
            { id: 'mini', link: '/s?pub_categoryLevel1=statues&pub_statueScale=mini' },
            {
              id: 'numbered',
              link: '/s?pub_categoryLevel1=statues&pub_editionType=has_any:numbered',
            },
            {
              id: 'exclusive',
              link: '/s?pub_categoryLevel1=statues&pub_editionType=has_any:exclusive',
            },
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
            { id: 'graded', link: `/s?pub_categoryLevel1=trading-cards&${GRADED}` },
            ...rawCardsMaybe,
            { id: 'sealed', link: '/s?pub_categoryLevel1=trading-cards&pub_box=sealed' },
            {
              id: 'chase',
              link: '/s?pub_categoryLevel1=trading-cards&pub_cardType=has_any:chase-parallel',
            },
            {
              id: 'autographed',
              link: '/s?pub_categoryLevel1=trading-cards&pub_cardType=has_any:autograph',
            },
            {
              id: 'sketch',
              link: '/s?pub_categoryLevel1=trading-cards&pub_cardType=has_any:sketch',
            },
            { id: 'lots', link: lotsWith('cards') },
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
            { id: 'funkoPop', link: `${categoryLink('vinyl-figures')}&${funkoPops}` },
            {
              id: 'convention',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_editionType=has_any:convention',
            },
            {
              id: 'chase',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_editionType=has_any:chase',
            },
            // Two answers of a "Select multiple" field: keywords (see FILTERS at the top)
            { id: 'glowFlocked', keywords: 'glow flocked' },
            { id: 'jumbo', link: '/s?pub_categoryLevel1=vinyl-figures&pub_vinylType=jumbo' },
            {
              id: 'ridesMoments',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_vinylType=rides-moments',
            },
            { id: 'mini', link: '/s?pub_categoryLevel1=vinyl-figures&pub_vinylType=mini' },
            { id: 'lots', link: lotsWith('vinyl') },
          ],
        },
        {
          id: 'hot',
          links: [
            // Each universe's Pops: the universe filter and the Funko Pop! vinyl types
            {
              id: 'marvel',
              link: `${categoryLink('vinyl-figures')}&pub_universe=marvel&${funkoPops}`,
            },
            {
              id: 'dc',
              link: `${categoryLink('vinyl-figures')}&pub_universe=dc&${funkoPops}`,
            },
            {
              id: 'starWars',
              link: `${categoryLink('vinyl-figures')}&pub_universe=star-wars&${funkoPops}`,
            },
            {
              id: 'disney',
              link: `${categoryLink('vinyl-figures')}&pub_universe=disney&${funkoPops}`,
            },
            {
              id: 'pixar',
              link: `${categoryLink('vinyl-figures')}&pub_universe=pixar&${funkoPops}`,
            },
            {
              id: 'harryPotter',
              link: `${categoryLink('vinyl-figures')}&pub_universe=harry-potter&${funkoPops}`,
            },
            { id: 'vaulted', link: '/s?pub_categoryLevel1=vinyl-figures&pub_retired=retired' },
            {
              id: 'signed',
              link: '/s?pub_categoryLevel1=vinyl-figures&pub_editionType=has_any:signed',
            },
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
            { id: 'retired', link: '/s?pub_categoryLevel1=lego-sets&pub_retired=retired' },
            { id: 'builtWithBox', link: '/s?pub_categoryLevel1=lego-sets&pub_box=opened' },
            { id: 'minifigures', link: '/s?pub_categoryLevel1=lego-sets&pub_legoType=minifigure' },
            { id: 'minifigureLots', link: lotsWith('lego') },
            { id: 'ucs', keywords: 'Ultimate Collector Series' },
            { id: 'polybags', link: '/s?pub_categoryLevel1=lego-sets&pub_legoType=polybag' },
            { id: 'bulk', link: '/s?pub_categoryLevel1=lego-sets&pub_legoType=bulk' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'starWars', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=star-wars' },
            { id: 'marvel', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=marvel' },
            { id: 'pixar', link: '/s?pub_categoryLevel1=lego-sets&pub_universe=pixar' },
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
            { id: 'tShirts', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=t-shirt' },
            { id: 'hoodies', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=hoodie-jacket' },
            { id: 'hats', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=hat' },
            { id: 'bags', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=bag' },
            { id: 'pins', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=pin-patch' },
            { id: 'jewelry', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=jewelry' },
            { id: 'socks', link: '/s?pub_categoryLevel1=apparel&pub_apparelType=socks' },
            {
              id: 'vintageTees',
              link: '/s?pub_categoryLevel1=apparel&pub_apparelType=t-shirt&pub_era=vintage',
            },
          ],
        },
        {
          id: 'hot',
          links: [
            {
              id: 'marvelTees',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=marvel&pub_apparelType=t-shirt',
            },
            {
              id: 'dcHoodies',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=dc&pub_apparelType=hoodie-jacket',
            },
            {
              id: 'starWarsJackets',
              link:
                '/s?pub_categoryLevel1=apparel&pub_universe=star-wars&pub_apparelType=hoodie-jacket',
            },
            {
              id: 'houseScarves',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=harry-potter&pub_apparelType=scarf',
            },
            {
              id: 'mickeyEars',
              link: '/s?pub_categoryLevel1=apparel&pub_universe=disney&pub_apparelType=ears',
            },
            { id: 'loungefly', keywords: 'Loungefly' },
            {
              id: 'convention',
              link: '/s?pub_categoryLevel1=apparel&pub_editionType=has_any:convention',
            },
            // Vintage tees, with "90s" in the title or description
            {
              id: 'nineties',
              link: '/s?pub_categoryLevel1=apparel&pub_apparelType=t-shirt&pub_era=vintage',
              keywords: '90s',
            },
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
            { id: 'replicas', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=replica' },
            { id: 'helmets', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=helmet-mask' },
            { id: 'costumes', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=costume' },
            { id: 'armor', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=armor' },
            { id: 'wands', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=wand' },
            {
              id: 'lightsabers',
              link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=lightsaber',
            },
            { id: 'shields', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=shield' },
            { id: 'wigs', link: '/s?pub_categoryLevel1=cosplay-props&pub_propType=wig-accessory' },
          ],
        },
        {
          id: 'hot',
          links: [
            {
              id: 'marvelShields',
              link: '/s?pub_categoryLevel1=cosplay-props&pub_universe=marvel&pub_propType=shield',
            },
            {
              id: 'starWarsHelmets',
              link:
                '/s?pub_categoryLevel1=cosplay-props&pub_universe=star-wars&pub_propType=helmet-mask',
            },
            { id: 'gauntlet', keywords: 'Infinity Gauntlet' },
            {
              id: 'marvelHelmets',
              link:
                '/s?pub_categoryLevel1=cosplay-props&pub_universe=marvel&pub_propType=helmet-mask',
            },
            {
              id: 'dcMasks',
              link: '/s?pub_categoryLevel1=cosplay-props&pub_universe=dc&pub_propType=helmet-mask',
            },
            { id: 'stormtrooper', keywords: 'Stormtrooper armor' },
            {
              id: 'hpWands',
              link:
                '/s?pub_categoryLevel1=cosplay-props&pub_universe=harry-potter&pub_propType=wand',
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
            { id: 'comics', link: lotsWith('comics') },
            { id: 'figures', link: lotsWith('figures') },
            { id: 'cards', link: lotsWith('cards') },
            { id: 'lego', link: lotsWith('lego') },
            { id: 'vinyl', link: lotsWith('vinyl') },
            { id: 'apparel', link: lotsWith('apparel') },
            { id: 'sealed', link: '/s?pub_categoryLevel1=bundles-lots&pub_box=sealed' },
          ],
        },
        {
          id: 'hot',
          links: [
            { id: 'runs', link: '/s?pub_categoryLevel1=bundles-lots&pub_lotType=complete-run' },
            { id: 'starter', link: '/s?pub_categoryLevel1=bundles-lots&pub_lotType=starter' },
            { id: 'graded', link: `/s?pub_categoryLevel1=bundles-lots&${GRADED}` },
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
            { id: 'fantasticFour', link: '/s?pub_universe=marvel', keywords: 'Fantastic Four' },
            {
              id: 'guardians',
              link: '/s?pub_universe=marvel',
              keywords: 'Guardians of the Galaxy',
            },
            { id: 'justiceLeague', link: '/s?pub_universe=dc', keywords: 'Justice League' },
            { id: 'gotham', link: '/s?pub_universe=dc', keywords: 'Gotham' },
            { id: 'cloneWars', link: '/s?pub_universe=star-wars', keywords: 'Clone Wars' },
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
