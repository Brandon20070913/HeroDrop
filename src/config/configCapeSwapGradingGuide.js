// CapeSwap grading guide (trust rebuild 2-2): the page at /grading-guide.
//
// What the page says is in src/translations/en.json, under "HeroDrop.gradingGuide.". The five
// grades' names and one-line definitions are under "HeroDrop.grades.". Every text can also be
// changed in Console > Build > Content > Marketplace texts.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy. The page's on/off switch is `gradingGuide` in
// src/config/configCapeSwapTrust.js.
const configCapeSwapGradingGuide = {
  // The category tabs, in order.
  //   id          picks the words: "HeroDrop.gradingGuide.tab.<id>" is the tab's name, and
  //               "HeroDrop.gradingGuide.<id>.<grade>.allowed1" (up to allowed3) and
  //               ".photo1" (up to photo3) are what each grade allows and its photo labels.
  //   categories  the Console listing category IDs whose listings open the guide on this tab
  //               (the "See the grading guide" links on a listing and in the sell form).
  //   draft       true shows a DRAFT tag on the tab and a line saying the wording is a draft.
  //               Set it to false once the owner has checked that tab's wording.
  tabs: [
    { id: 'comics', categories: ['comics'], draft: false },
    { id: 'action-figures', categories: ['action-figures'], draft: true },
    { id: 'statues', categories: ['statues'], draft: true },
    { id: 'trading-cards', categories: ['trading-cards'], draft: true },
    { id: 'vinyl-figures', categories: ['vinyl-figures'], draft: true },
    { id: 'lego-sets', categories: ['lego-sets'], draft: true },
    {
      id: 'everything-else',
      categories: ['apparel', 'cosplay-props', 'bundles-lots'],
      draft: true,
    },
  ],

  // Example photos: 3 for each grade of each tab. Until a photo is added, its spot shows an
  // empty frame with its label ("front", "spine" ...).
  //
  // To add one: put the photo in public/static/grading-guide/ (a square JPG, about 600 by 600
  // pixels, of an item you own, with no studio artwork or logos in view), then write its
  // address below, under "<tab id>.<grade ID>", in the order of the labels. For example:
  //   'comics.like-new': ['/static/grading-guide/comics-like-new-front.jpg', null, null],
  // null keeps a spot empty.
  photos: {},
};

export default configCapeSwapGradingGuide;
