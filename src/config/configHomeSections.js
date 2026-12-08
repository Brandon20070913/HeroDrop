// CapeSwap home page: the six sections under the universe tiles.
//
//   Fresh Drops, Picked For You, Collect For Less, Why Collectors Pick CapeSwap,
//   Build Your Collection, and Join the CapeSwap Crew.
//
// WHERE THINGS ARE
// - The WORDS of these sections (titles, lines, button labels) are in
//   src/translations/en.json, in the lines whose name starts with "HeroDrop.homeSections.".
//   The rest of the home page keeps its words there too, so all of it can be translated
//   the same way.
// - Everything else is in this file: on/off switches, links, pictures, events and news.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// LINKS are the part of the address after the site name, for example "/s?sort=createdAt".
// Search addresses use the same form as the search page: open the search page, pick the
// filters you want, and copy the part of the address from "/s" on.
//
// PICTURES go in the folder public/static/home/. The address here is "/static/home/" and the
// file name. The sizes each picture needs are written next to it.
// Never use publisher or studio logos, or pictures of known characters, in these pictures.
const configHomeSections = {
  // ON/OFF for each section. false hides that section from the home page.
  sections: {
    freshDrops: true,
    pickedForYou: true,
    collectForLess: true,
    whyCapeSwap: true,
    buildYourCollection: true,
    crew: true,
  },

  // ===== 1. FRESH DROPS =====
  // A row of big photo tiles with the newest listings.
  freshDrops: {
    // How many of the newest listings to show (listings without a photo are skipped)
    count: 12,
    // Where "SEE ALL" goes: the search page, newest first
    seeAllLink: '/s?sort=createdAt',
    // Where the "Got something to sell?" tile goes (it shows when there are fewer than 4 listings)
    sellLink: '/l/new',
  },

  // ===== 2. PICKED FOR YOU =====
  // A row of cards picked for each visitor: from their hearts, else from what they looked at,
  // else what is new across the universes.
  pickedForYou: {
    // How many cards at most
    count: 12,
    // With fewer picks than this, the section is hidden
    minimum: 4,
    // How many recently viewed listings the browser remembers (kept on the visitor's own device)
    recentlyViewedKept: 20,
    // In the "Trending with collectors" picks: at most this many from one universe
    perUniverse: 2,
    // Where "SEE ALL" goes
    seeAllLink: '/s?sort=createdAt',
  },

  // ===== 3. COLLECT FOR LESS =====
  // The dark band with four photo tiles.
  collectForLess: {
    // The underlined "SEE ALL" link at the top right: the search page, lowest price first
    seeAllLink: '/s?sort=-price',

    // The four tiles, in order: tall left, tall middle, short right top, short right bottom.
    // Their words are in en.json ("HeroDrop.homeSections.collectForLess.tile.<id>...").
    //
    //   id        a short name, used once (it picks the words)
    //   link      the page the tile opens
    //   maxPrice  instead of a link: the search for prices from $0 up to this many US dollars.
    //             The label shows the same number ("Under $25").
    //   image     the picture. Tall tiles: 800 x 1040 pixels. Short tiles: 800 x 500 pixels.
    //
    // The "grandOpening" tile shows only while the grand opening offer is on
    // (src/config/heroDropPromo.js). While the offer is off, the "fresh" tile takes its place.
    tiles: [
      {
        id: 'grandOpening',
        // There is no grand opening page yet, so this opens the search page.
        // When a grand opening page exists, put its address here.
        link: '/s',
        image: '/static/home/collect-grand-opening.jpg',
      },
      {
        id: 'under25',
        maxPrice: 25,
        image: '/static/home/collect-under-25.jpg',
      },
      {
        // "Box" listing field: Opened or No box
        id: 'openBox',
        link: '/s?pub_box=opened,no-box',
        image: '/static/home/collect-open-box.jpg',
      },
      {
        // There is no "bundle or lot" field or category yet, so this is a word search for "lot".
        // When you add the category (see herodrop-kit/CONSOLE-TODO.md, Part 14), change this to
        // '/s?pub_categoryLevel1=bundles-lots'
        id: 'bundles',
        link: '/s?keywords=lot',
        image: '/static/home/collect-bundles.jpg',
      },
    ],
    // Takes the place of the "grandOpening" tile while the offer is off
    tileWhenOfferIsOff: {
      id: 'fresh',
      link: '/s?sort=createdAt',
      image: '/static/home/collect-grand-opening.jpg',
    },
  },

  // ===== 4. WHY COLLECTORS PICK CAPESWAP =====
  // Four perks and a button. The perks' words are in en.json.
  // "Earn rewards" shows only while Rewards is switched on in configHeroDropPremium.js
  // (its percent is read from there). While it is off, "Free to list" takes its place.
  whyCapeSwap: {
    // Where "SEE ALL THE PERKS" goes. The site has its own page there.
    perksPageLink: '/why-capeswap',
  },

  // ===== 5. BUILD YOUR COLLECTION =====
  // The gray band with nine dark buttons. The year in the title is always the current year.
  //
  //   id        a short name, used once (it picks the words in en.json)
  //   emoji     the small picture in front of the words
  //   link      the page it opens. Two special values:
  //               'collection'  the visitor's own collection (the create account page when signed out)
  //               'premium'     the Premium page (the button hides while Premium is off)
  //   maxPrice  instead of a link: the search for prices from $0 up to this many US dollars.
  //             The label shows the same number ("Under $25").
  buildYourCollection: {
    buttons: [
      { id: 'freshDrops', emoji: '🔥', link: '/s?sort=createdAt' },
      { id: 'under25', emoji: '💸', maxPrice: 25 },
      { id: 'giftsUnder50', emoji: '🎁', maxPrice: 50 },
      // "Box" listing field: Sealed
      { id: 'stillSealed', emoji: '📦', link: '/s?pub_box=sealed' },
      // "Box" listing field: Opened or No box
      { id: 'looseDisplayed', emoji: '🧸', link: '/s?pub_box=opened,no-box' },
      { id: 'legoSets', emoji: '🧱', link: '/s?pub_categoryLevel1=lego-sets' },
      { id: 'collectionWorth', emoji: '📈', link: 'collection' },
      { id: 'goPremium', emoji: '⭐', link: 'premium' },
      { id: 'startSelling', emoji: '🚀', link: '/l/new' },
    ],
  },

  // ===== 6. JOIN THE CAPESWAP CREW =====
  crew: {
    // The Discord invite link, for example 'https://discord.gg/abc123'.
    // While it is empty, the "JOIN OUR DISCORD" button is hidden.
    discordLink: '',

    // How many events show at most
    maxEvents: 3,
    // A past event stays on the list for this many days after it ends, marked "Past event"
    keepPastEventsDays: 60,

    // The events. Add a new one by copying a line. The list sorts itself: upcoming events
    // first, the soonest at the top.
    //
    //   name   the event's name, as you want it shown
    //   start  the first day, as 'YYYY-MM-DD'
    //   end    the last day, as 'YYYY-MM-DD'. Leave it out for a one-day event.
    events: [{ name: 'CapeSwap Grand Opening', start: '2027-01-20' }],

    // The news cards: the newest 2 are shown. Add a new one by copying an item.
    //
    //   id       a short name, used once
    //   title    the headline
    //   date     the day it was posted, as 'YYYY-MM-DD'
    //   preview  one or two sentences
    //   image    the picture, 800 x 600 pixels
    //   link     the page "READ MORE" opens. It must be a page that exists.
    //   needs    optional: 'premium' shows the card only while Premium is switched on
    news: [
      {
        id: 'opening-day',
        title: 'CapeSwap opens on January 20, 2027',
        date: '2026-12-07',
        preview:
          'Mark the date. CapeSwap opens to every collector on January 20, 2027. Make your free account now and you will hear first.',
        image: '/static/home/news-opening-day.jpg',
        link: '/p/about',
      },
      {
        id: 'premium',
        title: 'Meet CapeSwap Premium',
        date: '2026-12-07',
        preview:
          "A members' email with new listings, a Premium badge next to your name, and a chance at the Premium picks shelf.",
        image: '/static/home/news-premium.jpg',
        link: '/premium',
        needs: 'premium',
      },
    ],
  },
};

export default configHomeSections;
