// HeroDrop: the news slider at the top of the home page.
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// The slides themselves are easiest to edit in Console, with no code: a home page section whose
// Section ID is "news", where each block is one slide. herodrop-kit/CONSOLE-TODO.md has the steps.
// Until that section has at least one slide, the site shows the starter slides below.
const configHeroDropNews = {
  // how many seconds a slide stays before the next one comes
  secondsPerSlide: 3,

  // The time zone of the start and end dates below (the same as the grand opening offer's), so
  // a slide starts and ends on the same day for every visitor.
  timeZone: 'America/Los_Angeles',

  // The first slide, always: what CapeSwap is, with three short chips and two buttons (Rival
  // Radar, finding 9). It is the home page's hero (its switch is sections.hero in
  // configHomeSections.js). Its words are in src/translations/en.json, under
  // "HeroDrop.capeswapHero."; the chips are in src/util/capeswapHeroPoints.js, with the fee from
  // configMoney.js. "Browse listings" becomes "Shop now" by itself once LAUNCH_MODE is open.
  introSlide: {
    id: 'intro',
    // about 25 words and two buttons, so it stays longer than the other slides
    secondsOnScreen: 8,
    titleKey: 'HeroDrop.capeswapHero.title',
    textKey: 'HeroDrop.capeswapHero.line',
  },

  // The starter slides, in order. No photos: a slide without a photo is CapeSwap ink (#16141c)
  // with a yellow dot pattern.
  //
  //   id          a short name, used once
  //   color       ink (the CapeSwap look). red, yellow, blue and purple also work.
  //   titleKey    the headline             (the words are in src/translations/en.json)
  //   textKeys    one or two lines of text (the words are in src/translations/en.json)
  //   buttonKey   the words on the button  (the words are in src/translations/en.json)
  //   buttonLink  the page the button opens, as the part of the address after the site name
  //   startDate   optional: the first day the slide shows, as 'YYYY-MM-DD', for example
  //               '2027-01-15'. Leave it out to show the slide right away.
  //   endDate     optional: the last day the slide shows, as 'YYYY-MM-DD'. Leave it out to keep
  //               the slide. A date written any other way is ignored.
  //
  // "offer: true" marks the grand opening slide. Its words, code, numbers and last day come from
  // src/config/heroDropPromo.js, so it always says what checkout really does, and it goes away
  // by itself when the offer is over.
  // CapeSwap launch switch (LAUNCH_MODE): while buying is closed (sellers_only), this slide comes
  // right after the launch announcement below, before the Console or starter slides, and the
  // grand opening offer slide waits until
  // buying opens. Its date comes from LAUNCH_BUYING_OPENS (src/config/configCapeSwapLaunchMode.js).
  buyingOpensSlide: {
    id: 'buying-opens',
    color: 'ink',
    titleKey: 'HeroDrop.launchMode.news.title',
    textKeys: ['HeroDrop.launchMode.news.text'],
    buttonKey: 'HeroDrop.home.startSelling',
    buttonLink: '/l/new',
  },

  // The launch announcement ("FINALLY, CAPESWAP IS HERE!"), December 2026. It is the second
  // slide while the launch switch (LAUNCH_MODE) says sellers_only, and it goes away by itself
  // once LAUNCH_MODE is open, because it says "prelaunch for sellers only". It has its own look
  // (near black, the poster font Anton, the headline next to the text on wide screens), so
  // its words are fixed here instead of coming from Console.
  //
  //   secondsOnScreen  how long it stays before the next slide. It has about 75 words, so it
  //                    stays longer than the other slides (secondsPerSlide above).
  //   titleKey         the headline. The page shows it in capitals.
  //   textKeys         the paragraphs. <hl>...</hl> in the words makes those words yellow.
  //   buttonKey        the words on the button. The button goes where the Sell button in the
  //                    top bar goes (src/util/capeswapSellLink.js).
  launchAnnouncementSlide: {
    id: 'launch-announcement',
    secondsOnScreen: 10,
    titleKey: 'HeroDrop.news.launchAnnouncement.title',
    textKeys: [
      'HeroDrop.news.launchAnnouncement.text1',
      'HeroDrop.news.launchAnnouncement.text2',
      'HeroDrop.news.launchAnnouncement.text3',
      'HeroDrop.news.launchAnnouncement.text4',
    ],
    buttonKey: 'HeroDrop.home.startSelling',
  },

  starterSlides: [
    { id: 'grand-opening', offer: true, color: 'ink' },
    {
      id: 'guarantee',
      color: 'ink',
      titleKey: 'HeroDrop.news.guarantee.title',
      // The same words as the Guarantee card further down the page (Rival Radar, finding 11)
      textKeys: ['HeroDrop.news.guarantee.promise', 'HeroDrop.news.guarantee.check'],
      buttonKey: 'HeroDrop.news.guarantee.button',
      // The Returns and refunds page is the CapeSwap Guarantee page
      buttonLink: '/p/returns-and-refunds',
    },
  ],
};

export default configHeroDropNews;
