// HeroDrop switches and links. After changing a value, save the file.
// On your own computer the page updates by itself. The online site needs a new deploy.
//
// The grand opening offer (its on/off switch, code, percent, cap and last day) has its own
// file now: src/config/heroDropPromo.js
const configHeroDrop = {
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
