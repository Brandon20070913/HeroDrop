// HeroDrop footer: the link groups in the dark footer at the bottom of every page.
//
// The footer has two rows of link groups.
//
// Row 1 (About, Help, Sell) is the "starter" list below. It shows until Console has footer
// content blocks that begin with a heading (Console > Build > Content > Footer). From then on
// the Console blocks are row 1 and this list is not used. The words to paste are in
// herodrop-kit/CONSOLE-TODO.md.
//
// Row 2 (Universes, Categories, Condition) is not typed in anywhere. The site builds it from the
// listing settings in Console, so it follows them by itself.
//
// The rule for this file: every link opens a page that exists. A page that is not written yet
// gets no line here.
const configHeroDropFooter = {
  // Row 1, group by group. In each link:
  // - "label" is a text key in src/translations/en.json
  // - "page" is the page's name in src/routing/routeConfiguration.js
  // - "params" fills in the changing part of that page's address
  // - "hash" jumps to a part of the page (a Section ID in Console)
  // - "policy" (in place of "page") is one of the policy pages from configHeroDropPolicy.js:
  //   'fees', 'shipping' or 'returns'. These links show only while the links are switched on
  //   in that file.
  // - "launchBasic" is a build id from configLaunchBasics.js: the link shows only while that
  //   build is switched on.
  starterGroups: [
    {
      id: 'about',
      title: 'HeroDrop.footer.group.about',
      links: [
        // the About page from Console > Build > Content > Pages
        { label: 'HeroDrop.footer.link.about', page: 'CMSPage', params: { pageId: 'about' } },
        // the "How HeroDrop works" part of the About page
        {
          label: 'HeroDrop.footer.link.howItWorks',
          page: 'CMSPage',
          params: { pageId: 'about' },
          hash: 'how-it-works',
        },
        // the buyer rules are written in the Terms of Service
        { label: 'HeroDrop.footer.link.buyerRules', page: 'TermsOfServicePage' },
        // the Premium membership page. It exists only while Premium is switched on in
        // configHeroDropPremium.js, and a link to a page that does not exist is left out.
        { label: 'HeroDrop.footer.link.premium', page: 'PremiumPage' },
      ],
    },
    {
      id: 'help',
      title: 'HeroDrop.footer.group.help',
      links: [
        // the Customer Service page: questions and answers, and how to contact HeroDrop
        { label: 'HeroDrop.footer.link.customerService', page: 'CustomerServicePage' },
        // the three policy pages from Console > Build > Content > Pages
        { label: 'HeroDrop.footer.link.fees', policy: 'fees' },
        { label: 'HeroDrop.footer.link.shippingRules', policy: 'shipping' },
        { label: 'HeroDrop.footer.link.returns', policy: 'returns' },
        // launch basics, Build 4: the Seller Protection page, only while the build is on
        {
          label: 'HeroDrop.launch.sellerProtection.footerLink',
          page: 'SellerProtectionPage',
          launchBasic: 'sellerProtection',
        },
        { label: 'HeroDrop.footer.link.translate', page: 'TranslatePage' },
        // these two ask a signed-out visitor to sign in first
        { label: 'HeroDrop.footer.link.hearts', page: 'FavoriteListingsPage' },
        { label: 'HeroDrop.footer.link.cart', page: 'CartPage' },
      ],
    },
    {
      id: 'sell',
      title: 'HeroDrop.footer.group.sell',
      // a signed-out visitor goes to the public Sell page (util/capeswapSellLink.js)
      links: [{ label: 'HeroDrop.footer.link.startSelling', page: 'NewListingPage' }],
    },
  ],

  // Row 2: the IDs of the two listing fields behind "Universes" and "Condition"
  // (Console > Build > Listings > Listing fields). "Categories" needs no ID.
  universeFieldKey: 'universe',
  conditionFieldKey: 'condition',
};

export default configHeroDropFooter;
