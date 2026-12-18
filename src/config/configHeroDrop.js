// HeroDrop switches and links. After changing a value, save the file.
// On your own computer the page updates by itself. The online site needs a new deploy.
//
// The grand opening offer (its on/off switch, code, percent, cap and last day) has its own
// file now: src/config/heroDropPromo.js
const configHeroDrop = {
  // "Every order is covered by the CapeSwap Guarantee." in the slim yellow top bar, taking
  // turns with the grand opening offer. false leaves it out.
  showGuaranteeStrip: true,

  // How many seconds each message of the slim yellow top bar stays before the next one comes
  topBarSecondsPerMessage: 5,

  // address of the newsletter sign-up page. Empty hides that block
  newsletterUrl: '',

  // The footer's TikTok, YouTube, Reddit and Discord icons. Each one shows only when its
  // setting holds a full https:// address, and then links there. TikTok and YouTube links typed
  // in Console are not used: they pointed to the old name's accounts. Instagram (and any other
  // network) still comes from Console > Build > Content > Footer.
  // The settings are read when the site is built: set them in .env (or on Render under
  // Environment), then build and deploy again. See .env-template.
  socialUrls: {
    tiktok: process.env.REACT_APP_SOCIAL_TIKTOK_URL,
    youtube: process.env.REACT_APP_SOCIAL_YOUTUBE_URL,
    reddit: process.env.REACT_APP_SOCIAL_REDDIT_URL,
    discord: process.env.REACT_APP_SOCIAL_DISCORD_URL,
  },

  // where the Translate link goes
  translatePath: '/translate',

  // The round picture with your initials at the top right of the desktop header.
  // true: a click opens your own public profile, and resting the mouse on it opens the account
  // menu (on a tablet, the first tap opens the menu). false: the old way, a click opens the menu.
  profileMenuOpensOnHover: true,

  // HeroDrop's support email: the one place the site's code keeps it. Every address the code
  // shows and every email link it makes read this line: the Customer Service page's "Contact
  // us" button, its "No results" line and the "email us" links in its answers. To change the
  // address, change it here only.
  // Not covered: text typed in Console (the Fees, Shipping rules, Returns and refunds, Terms of
  // Service and Privacy policy pages). Change those in Console too.
  supportEmail: 'support@capeswap.com',

  // The universe tiles on the home page, in order. Each name is the ID of an option of the
  // "Universe" listing field in Console (Build > Listings > Listing fields). The tile shows that
  // option's label and opens the browse page filtered to it. A name that is not an option in
  // Console is skipped. The last tile, ALL, is added by the site and opens the full browse page.
  universeTiles: [
    'marvel',
    'dc',
    'image',
    'dark-horse',
    'indie',
    'disney',
    'pixar',
    'harry-potter',
    'star-wars',
  ],

  // How many listings one person can save with the heart. Sharetribe hands back at most 100
  // listings for one list of IDs, so do not go above 100.
  maxFavorites: 100,

  // How many items one person can keep in the shopping cart. Do not go above 100.
  maxCartItems: 50,

  // The Trusted Seller badge. A seller gets it when you set their "Seller status" to
  // "Trusted Seller" in Console (Manage > Users). Only you can set that.
  //
  // The badge is one of six drawings in src/assets/badges/ (their file names: cape, jet, ace,
  // bot, spark, ninja). The seller picks a "Badge style" when signing up, or on their profile.
  // This table says which drawing each style shows: on the left the option's ID in Console
  // (Build > Users > User fields > Badge style), on the right one of the six drawings. The
  // styles are listed in the order the profile shows them, and the first one is the default.
  //
  // The Console options are Keeper, Kitbash, Longbox, Airmail, Sketch and Cameo, with these
  // IDs. A member who saved any other style (the old options named after real heroes, or an
  // older drawing name) shows Keeper until they pick again; what they saved is kept, it just
  // isn't in this table.
  badgeDrawings: {
    keeper: 'cape',
    kitbash: 'jet',
    longbox: 'ace',
    airmail: 'bot',
    sketch: 'spark',
    cameo: 'ninja',
  },
};
export default configHeroDrop;
