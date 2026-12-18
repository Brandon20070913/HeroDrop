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
  // first, before the Console or starter slides, and the grand opening offer slide waits until
  // buying opens. Its date comes from LAUNCH_BUYING_OPENS (src/config/configCapeSwapLaunchMode.js).
  buyingOpensSlide: {
    id: 'buying-opens',
    color: 'ink',
    titleKey: 'HeroDrop.launchMode.news.title',
    textKeys: ['HeroDrop.launchMode.news.text'],
    buttonKey: 'HeroDrop.home.startSelling',
    buttonLink: '/l/new',
  },

  starterSlides: [
    { id: 'grand-opening', offer: true, color: 'ink' },
    {
      id: 'sell',
      color: 'ink',
      titleKey: 'HeroDrop.home.sellCard.title',
      textKeys: ['HeroDrop.home.sellCard.text'],
      buttonKey: 'HeroDrop.home.startSelling',
      buttonLink: '/l/new',
    },
    {
      id: 'guarantee',
      color: 'ink',
      titleKey: 'HeroDrop.news.guarantee.title',
      textKeys: ['HeroDrop.news.guarantee.text'],
      buttonKey: 'HeroDrop.news.guarantee.button',
      // The Returns and refunds page is the CapeSwap Guarantee page
      buttonLink: '/p/returns-and-refunds',
    },
  ],
};

export default configHeroDropNews;
