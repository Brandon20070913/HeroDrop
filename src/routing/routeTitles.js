/**
 * Fix round 2, fix 5: every route's browser tab title, "Page name | CapeSwap", named after the
 * page's own heading.
 *
 * The route draws this title first, so it is in the server's page too. That matters most for
 * members-only pages: the server sends them empty, and their tab said only "CapeSwap" until the
 * browser drew the page (and never changed in a tab opened in the background). Once the page
 * draws, its own title (the same words, or a fuller one such as an item's name) takes over.
 *
 * Every route in routeConfiguration.js needs an entry here; routeTitles.test.js checks it.
 * The words are in en.json under "HeroDrop.routeTitle.*".
 */
import { parse } from '../util/urlHelpers';

const NEW_LISTING_TYPES = ['new', 'draft'];
const INBOX_TABS = { orders: 'inboxPurchases', sales: 'inboxSales', offers: 'inboxOffers' };

// Route name → the key after "HeroDrop.routeTitle.", or a function of the address that gives it
export const ROUTE_TITLE_KEYS = {
  LandingPage: 'home',
  CMSPage: 'info',
  SearchPage: ({ search }) => (`${parse(search || '').sold}` === '1' ? 'soldItems' : 'shopAll'),
  SearchPageWithListingType: ({ search }) =>
    `${parse(search || '').sold}` === '1' ? 'soldItems' : 'shopAll',
  ListingBasePage: 'item',
  ListingPage: 'item',
  MakeOfferPage: 'makeOffer',
  RequestQuotePage: 'requestQuote',
  CheckoutPage: 'checkout',
  CheckoutDetailsPage: 'checkoutDetails',
  CheckoutRedirectReturnPage: 'checkout',
  ListingPageVariant: 'item',
  NewListingPage: 'sellAnItem',
  EditListingPage: ({ params }) =>
    NEW_LISTING_TYPES.includes(params?.type) ? 'sellAnItem' : 'editListing',
  EditListingStripeOnboardingPage: ({ params }) =>
    NEW_LISTING_TYPES.includes(params?.type) ? 'sellAnItem' : 'editListing',
  ListingPageCanonical: 'item',
  ProfileBasePage: 'profile',
  ProfilePage: 'profile',
  ProfilePageVariant: 'profile',
  ProfileSettingsPage: 'profileSettings',
  LoginPage: 'login',
  SignupPage: 'signup',
  SignupForUserTypePage: 'signup',
  ConfirmPage: 'confirm',
  PasswordRecoveryPage: 'passwordRecovery',
  InboxBasePage: 'inboxSales',
  InboxPage: ({ params }) => INBOX_TABS[(params?.tab)] || 'inbox',
  OrderDetailsPage: 'orderDetails',
  OrderDetailsPageRedirect: 'orderDetails',
  KlarnaReturnPage: 'klarnaReturn',
  SaleDetailsPage: 'saleDetails',
  PickHeroesPage: 'pickHeroes',
  PackingSlipPage: 'packingSlip',
  SaleDetailsPageRedirect: 'saleDetails',
  ManageListingsPage: 'manageListings',
  CapeSwapBulkEditPage: 'bulkEdit',
  CapeSwapShopSetupPage: 'shopSetup',
  CapeSwapCreatorPage: 'creator',
  CapeSwapEmailSettingsPage: 'emailSettings',
  CapeSwapShopToolsPage: 'shopTools',
  CapeSwapEbayImportPage: 'importListings',
  CapeSwapAdminPage: 'admin',
  CapeSwapReviewPage: 'admin',
  CapeSwapSwitchesPage: 'switches',
  CapeSwapClaimsAdminPage: 'claims',
  // Anti-swap round 2
  CapeSwapEvidenceBundlePage: 'chargebackEvidence',
  // Protection suite
  CapeSwapDisputePackPage: 'disputePack',
  InsuranceReportPage: 'insuranceReport',
  ShelfCardPage: 'shelfCards',
  FavoriteListingsPage: 'hearts',
  CartPage: 'cart',
  AccountSettingsPage: 'contactDetails',
  ContactDetailsPage: 'contactDetails',
  ShipFromPage: 'shipFrom',
  CapeSwapAlertsPage: 'alerts',
  CapeSwapFollowingPage: 'following',
  CapeSwapAddressesPage: 'addresses',
  PasswordChangePage: 'passwordChange',
  StripePayoutPage: 'payouts',
  StripePayoutOnboardingPage: 'payouts',
  PaymentMethodsPage: 'paymentMethods',
  ManageAccountPage: 'manageAccount',
  MembershipPage: 'membership',
  TermsOfServicePage: 'terms',
  PrivacyPolicyPage: 'privacy',
  TranslatePage: 'translate',
  CustomerServicePage: 'customerService',
  RepairPage: 'repair',
  WhyCapeSwapPage: 'whyCapeSwap',
  SellPage: 'sell',
  SellerHelpPage: 'sellerHelp',
  SellerProtectionPage: 'sellerProtection',
  GradingGuidePage: 'gradingGuide',
  HallOfFamePage: 'hallOfFame',
  BadgeGuidePage: 'badgeGuide',
  ProhibitedItemsPage: 'prohibitedItems',
  RightsOwnersPage: 'rightsOwners',
  GrandOpeningTermsPage: 'grandOpeningTerms',
  PremiumPage: 'premium',
  PremiumWelcomePage: 'premiumWelcome',
  Styleguide: 'styleguide',
  StyleguideGroup: 'styleguide',
  StyleguideComponent: 'styleguide',
  StyleguideComponentExample: 'styleguide',
  StyleguideComponentExampleRaw: 'styleguide',
  NoAccessPage: 'noAccess',
  NotFoundPage: 'notFound',
  PasswordResetPage: 'passwordReset',
  EmailVerificationPage: 'emailVerification',
  PreviewResolverPage: 'preview',
};

/**
 * The translation key of a route's tab title (before " | CapeSwap" is added).
 *
 * @param {string} routeName
 * @param {Object} where { params, search }
 * @returns {string} a key in en.json
 */
export const routeTitleId = (routeName, where = {}) => {
  const entry = ROUTE_TITLE_KEYS[routeName];
  const key = typeof entry === 'function' ? entry(where) : entry;
  return `HeroDrop.routeTitle.${key || 'notFound'}`;
};
