// HeroDrop switches and links. After changing a value, save the file.
// On your own computer the page updates by itself. The online site needs a new deploy.
const configHeroDrop = {
  // true shows the yellow bar on every page and the promo note on item pages.
  // Turn on only when the discount is really being given
  grandOpeningPromo: false,

  // last day of the promo as 'YYYY-MM-DD', for example '2027-01-15'.
  // After that day the promo hides itself. Empty means no end date
  grandOpeningEndDate: '',

  // gray one-line strip under the menu
  showGuaranteeStrip: true,

  // address of the newsletter sign-up page. Empty hides that block
  newsletterUrl: '',

  // address of the HeroDrop Reddit page. Empty hides that tile
  redditUrl: '',

  // where the Translate link goes
  translatePath: '/translate',
};
export default configHeroDrop;
