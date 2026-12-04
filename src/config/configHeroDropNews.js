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

  // The starter slides, in order. No photos: each one is a HeroDrop color with the dot pattern.
  //
  //   id          a short name, used once
  //   color       red, yellow, blue, purple or ink
  //   titleKey    the headline             (the words are in src/translations/en.json)
  //   textKeys    one or two lines of text (the words are in src/translations/en.json)
  //   buttonKey   the words on the button  (the words are in src/translations/en.json)
  //   buttonLink  the page the button opens, as the part of the address after the site name
  //
  // "offer: true" marks the grand opening slide. Its words, code, numbers and last day come from
  // src/config/heroDropPromo.js, so it always says what checkout really does, and it goes away
  // by itself when the offer is over.
  starterSlides: [
    { id: 'grand-opening', offer: true, color: 'red' },
    {
      id: 'sell',
      color: 'yellow',
      titleKey: 'HeroDrop.home.sellCard.title',
      textKeys: ['HeroDrop.home.sellCard.text'],
      buttonKey: 'HeroDrop.home.startSelling',
      buttonLink: '/l/new',
    },
    {
      id: 'guarantee',
      color: 'blue',
      titleKey: 'HeroDrop.news.guarantee.title',
      textKeys: ['HeroDrop.news.guarantee.text'],
      buttonKey: 'HeroDrop.news.guarantee.button',
      // There is no page about the Guarantee yet, so this opens the About page.
      // When a Guarantee page exists, put its address here.
      buttonLink: '/p/about',
    },
  ],
};

export default configHeroDropNews;
