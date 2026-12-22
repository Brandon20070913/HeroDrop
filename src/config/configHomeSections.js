// CapeSwap home page: the news slider at the top (its first slide is the hero), and the sections
// under the universe tiles.
//
//   Fresh Drops (with a "Picked for you" tab), Collect For Less, Why Collectors Pick CapeSwap,
//   Fresh on shelves, Founding sellers, Build Your Collection, and Join the CapeSwap Crew.
//   Since the "50 fixes" job (#2) Picked For You is a tab of Fresh Drops; its switch below turns
//   that tab on or off.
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
    // the news slider at the very top. Its slides and how fast it moves are in
    // src/config/configHeroDropNews.js
    news: true,
    // the hero: headline, three trust points, "Start selling" and "Browse listings". It is the
    // slider's first slide. With the slider switched off it is its own section, first on the page.
    hero: true,
    freshDrops: true,
    // "From sellers you follow": only for a signed-in member who follows a seller, and only
    // while the server setting FOLLOW_SELLERS is on. Its numbers are in
    // config/configCapeSwapBuying.js (follows).
    followedSellers: true,
    // the "Picked for you" tab of Fresh Drops
    pickedForYou: true,
    collectForLess: true,
    whyCapeSwap: true,
    // the gray band with the dark shortcut buttons, right before Join the CapeSwap Crew
    buildYourCollection: true,
    // "Fresh on shelves": buyers' approved shelf photos (22 features, 22). The row hides
    // itself until there are 4 approved photos (config/configFeatures22.js).
    freshOnShelves: true,
    // real seller shops, shown once enough sellers have live listings (foundingSellers below)
    foundingSellers: true,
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
  // The second tab of Fresh Drops: listings picked for each visitor from their hearts, else
  // from what they looked at. A visitor with neither gets no tab (the picks would be new
  // listings, the same as Fresh Drops).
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
    //
    // imageSmall: the same photo 400px wide, for phones (fix #12 of the "50 fixes" job).
    // Leave it out and phones get the big photo.
    // A "grandOpening" tile (link and image like the others) shows the offer's numbers. Since
    // the "50 fixes" job (#1) it is not used: the big grand opening block sits right above this
    // section, so the first tile is "Gifts under $50" instead.
    tiles: [
      {
        id: 'giftsUnder50',
        maxPrice: 50,
        image: '/static/home/collect-grand-opening.jpg',
        imageSmall: '/static/home/collect-grand-opening-400.jpg',
      },
      {
        id: 'under25',
        maxPrice: 25,
        image: '/static/home/collect-under-25.jpg',
        imageSmall: '/static/home/collect-under-25-400.jpg',
      },
      {
        // "Box" listing field: Opened or No box
        id: 'openBox',
        link: '/s?pub_box=opened,no-box',
        image: '/static/home/collect-open-box.jpg',
        imageSmall: '/static/home/collect-open-box-400.jpg',
      },
      {
        // The "Bundles and lots" listing category (ID bundles-lots), set in
        // Console > Build > Listings > Listing categories. Keep the ID as it is.
        id: 'bundles',
        link: '/s?pub_categoryLevel1=bundles-lots',
        image: '/static/home/collect-bundles.jpg',
        imageSmall: '/static/home/collect-bundles-400.jpg',
      },
    ],
    // Takes the place of the "grandOpening" tile while the offer is off
    tileWhenOfferIsOff: {
      id: 'fresh',
      link: '/s?sort=createdAt',
      image: '/static/home/collect-grand-opening.jpg',
      imageSmall: '/static/home/collect-grand-opening-400.jpg',
    },
  },

  // ===== 4. WHY COLLECTORS PICK CAPESWAP =====
  // Four perks and a button. The perks' words are in en.json.
  // "Earn rewards" shows only while Rewards is switched on (new 12, 12 in configNew12.js)
  // (its percent is read from there). While it is off, "Free to list" takes its place.
  whyCapeSwap: {
    // Where "SEE ALL THE PERKS" goes. The site has its own page there.
    perksPageLink: '/why-capeswap',
  },

  // ===== 5. BUILD YOUR COLLECTION =====
  // The gray band with nine dark buttons, right before Join the CapeSwap Crew: 3 across on
  // computers, 2 on tablets, 1 on phones. The year in the title is always the current year.
  // Add a button by copying a line (and adding its words in en.json); the order here is the
  // order on the page.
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

  // ===== FOUNDING SELLERS =====
  // Real seller shops: picture, name, the Trusted Seller seal when earned and the number of
  // live listings. Nothing shows until enough sellers have enough live listings. The
  // "JOIN OUR DISCORD" link under it is crew.discordLink below.
  foundingSellers: {
    // Live listings a seller needs to be shown
    minListings: 3,
    // Sellers with that many needed before the strip shows at all
    minSellers: 4,
    // The most sellers shown
    max: 8,
  },

  // ===== 6. JOIN THE CAPESWAP CREW =====
  crew: {
    // The Discord invite link, for example 'https://discord.gg/abc123'.
    // While it is empty, the "JOIN OUR DISCORD" button is hidden.
    // It is the same setting as the footer's Discord icon, REACT_APP_SOCIAL_DISCORD_URL
    // (see .env-template), so the invite is set in one place.
    discordLink: process.env.REACT_APP_SOCIAL_DISCORD_URL || '',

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
    //   startsWhenBuyingOpens  optional: true takes the day from the server setting
    //          LAUNCH_BUYING_OPENS (src/config/configCapeSwapLaunchMode.js), so it always
    //          matches "Buying opens ..." on the site. "start" is used without that answer.
    events: [{ name: 'CapeSwap Grand Opening', start: '2027-01-20', startsWhenBuyingOpens: true }],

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
        // CapeSwap launch switch (LAUNCH_MODE): this card's words follow the switch. While
        // buying is closed it says when buying opens (the day from LAUNCH_BUYING_OPENS); once
        // buying is open it says so. The title and preview below are used only when the page
        // has no launch answer (the style guide).
        launchAware: true,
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
        // User friction Q8: no members' email yet (configHeroDropPremium.js firstLookEmailOn)
        preview: 'A Premium badge next to your name, and a chance at the Premium picks shelf.',
        image: '/static/home/news-premium.jpg',
        link: '/premium',
        needs: 'premium',
      },
    ],
  },
};

export default configHomeSections;
