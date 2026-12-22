import React from 'react';
import loadable from '@loadable/component';

import configHeroDrop from '../config/configHeroDrop';
import {
  getPremiumPagePath,
  getPremiumWelcomePath,
  isPremiumOn,
} from '../util/heroDropPremium';
import getPageDataLoadingAPI from '../containers/pageDataLoadingAPI';
import NotFoundPage from '../containers/NotFoundPage/NotFoundPage';
import PreviewResolverPage from '../containers/PreviewResolverPage/PreviewResolverPage';

// routeConfiguration needs to initialize containers first
// Otherwise, components will import form container eventually and
// at that point css bundling / imports will happen in wrong order.
import { NamedRedirect } from '../components';

const pageDataLoadingAPI = getPageDataLoadingAPI();

const AuthenticationPage = loadable(() => import(/* webpackChunkName: "AuthenticationPage" */ '../containers/AuthenticationPage/AuthenticationPage'));
const CapeSwapReviewPage = loadable(() => import(/* webpackChunkName: "CapeSwapReviewPage" */ '../containers/CapeSwapReviewPage/CapeSwapReviewPage'));
const CartPage = loadable(() => import(/* webpackChunkName: "CartPage" */ '../containers/CartPage/CartPage'));
const CheckoutPage = loadable(() => import(/* webpackChunkName: "CheckoutPage" */ '../containers/CheckoutPage/CheckoutPage'));
const CheckoutDetailsPage = loadable(() => import(/* webpackChunkName: "CheckoutDetailsPage" */ '../containers/CheckoutDetailsPage/CheckoutDetailsPage'));
const CMSPage = loadable(() => import(/* webpackChunkName: "CMSPage" */ '../containers/CMSPage/CMSPage'));
const ContactDetailsPage = loadable(() => import(/* webpackChunkName: "ContactDetailsPage" */ '../containers/ContactDetailsPage/ContactDetailsPage'));
// CapeSwap labels, Build 2: Account settings > Ship from
const ShipFromPage = loadable(() => import(/* webpackChunkName: "ShipFromPage" */ '../containers/ShipFromPage/ShipFromPage'));
// CapeSwap Build 8: the owner's switches page (/admin/switches)
const CapeSwapSwitchesPage = loadable(() => import(/* webpackChunkName: "CapeSwapSwitchesPage" */ '../containers/CapeSwapSwitchesPage/CapeSwapSwitchesPage'));
const CapeSwapClaimsAdminPage = loadable(() => import(/* webpackChunkName: "CapeSwapClaimsAdminPage" */ '../containers/CapeSwapClaimsAdminPage/CapeSwapClaimsAdminPage'));
const CapeSwapEvidenceBundlePage = loadable(() => import(/* webpackChunkName: "CapeSwapEvidenceBundlePage" */ '../containers/CapeSwapEvidenceBundlePage/CapeSwapEvidenceBundlePage'));
const CapeSwapDisputePackPage = loadable(() => import(/* webpackChunkName: "CapeSwapDisputePackPage" */ '../containers/CapeSwapDisputePackPage/CapeSwapDisputePackPage'));
// CapeSwap alerts, Build 7: Account settings > Alerts
const CapeSwapAlertsPage = loadable(() => import(/* webpackChunkName: "CapeSwapAlertsPage" */ '../containers/CapeSwapAlertsPage/CapeSwapAlertsPage'));
// CapeSwap Follow a seller (FOLLOW_SELLERS): Account settings > Following
const CapeSwapAddressesPage = loadable(() => import(/* webpackChunkName: "CapeSwapAddressesPage" */ '../containers/CapeSwapAddressesPage/CapeSwapAddressesPage'));
const CapeSwapFollowingPage = loadable(() => import(/* webpackChunkName: "CapeSwapFollowingPage" */ '../containers/CapeSwapFollowingPage/CapeSwapFollowingPage'));
const CapeSwapKlarnaReturnPage = loadable(() => import(/* webpackChunkName: "CapeSwapKlarnaReturnPage" */ '../containers/CapeSwapKlarnaReturnPage/CapeSwapKlarnaReturnPage'));
const EditListingPage = loadable(() => import(/* webpackChunkName: "EditListingPage" */ '../containers/EditListingPage/EditListingPage'));
const EmailVerificationPage = loadable(() => import(/* webpackChunkName: "EmailVerificationPage" */ '../containers/EmailVerificationPage/EmailVerificationPage'));
const RepairPage = loadable(() => import(/* webpackChunkName: "RepairPage" */ '../containers/RepairPage/RepairPage'));
const ShelfCardPage = loadable(() => import(/* webpackChunkName: "ShelfCardPage" */ '../containers/ShelfCardPage/ShelfCardPage'));
const PackingSlipPage = loadable(() => import(/* webpackChunkName: "PackingSlipPage" */ '../containers/PackingSlipPage/PackingSlipPage'));
const PickHeroesPage = loadable(() => import(/* webpackChunkName: "PickHeroesPage" */ '../containers/PickHeroesPage/PickHeroesPage'));
const InsuranceReportPage = loadable(() => import(/* webpackChunkName: "InsuranceReportPage" */ '../containers/InsuranceReportPage/InsuranceReportPage'));
const FavoriteListingsPage = loadable(() => import(/* webpackChunkName: "FavoriteListingsPage" */ '../containers/FavoriteListingsPage/FavoriteListingsPage'));
const InboxPage = loadable(() => import(/* webpackChunkName: "InboxPage" */ '../containers/InboxPage/InboxPage'));
const MakeOfferPage = loadable(() => import(/* webpackChunkName: "MakeOfferPage" */ '../containers/MakeOfferPage/MakeOfferPage'));
const LandingPage = loadable(() => import(/* webpackChunkName: "LandingPage" */ '../containers/LandingPage/LandingPage'));
const ListingPageCoverPhoto = loadable(() => import(/* webpackChunkName: "ListingPageCoverPhoto" */ /* webpackPrefetch: true */ '../containers/ListingPage/ListingPageCoverPhoto'));
const ListingPageCarousel = loadable(() => import(/* webpackChunkName: "ListingPageCarousel" */ /* webpackPrefetch: true */ '../containers/ListingPage/ListingPageCarousel'));
const ManageListingsPage = loadable(() => import(/* webpackChunkName: "ManageListingsPage" */ '../containers/ManageListingsPage/ManageListingsPage'));
const CapeSwapBulkEditPage = loadable(() => import(/* webpackChunkName: "CapeSwapBulkEditPage" */ '../containers/CapeSwapBulkEditPage/CapeSwapBulkEditPage'));
const CapeSwapCreatorPage = loadable(() => import(/* webpackChunkName: "CapeSwapCreatorPage" */ '../containers/CapeSwapCreatorPage/CapeSwapCreatorPage'));
const CapeSwapEmailSettingsPage = loadable(() => import(/* webpackChunkName: "CapeSwapEmailSettingsPage" */ '../containers/CapeSwapEmailSettingsPage/CapeSwapEmailSettingsPage'));
const CapeSwapShopToolsPage = loadable(() => import(/* webpackChunkName: "CapeSwapShopToolsPage" */ '../containers/CapeSwapShopToolsPage/CapeSwapShopToolsPage'));
const CapeSwapShopSetupPage = loadable(() => import(/* webpackChunkName: "CapeSwapShopSetupPage" */ '../containers/CapeSwapShopSetupPage/CapeSwapShopSetupPage'));
const CapeSwapEbayImportPage = loadable(() => import(/* webpackChunkName: "CapeSwapEbayImportPage" */ '../containers/CapeSwapEbayImportPage/CapeSwapEbayImportPage'));
const ManageAccountPage = loadable(() => import(/* webpackChunkName: "ManageAccountPage" */ '../containers/ManageAccountPage/ManageAccountPage'));
// CapeSwap Premium and Gold: Account settings > Membership
const MembershipPage = loadable(() => import(/* webpackChunkName: "MembershipPage" */ '../containers/MembershipPage/MembershipPage'));
const PasswordChangePage = loadable(() => import(/* webpackChunkName: "PasswordChangePage" */ '../containers/PasswordChangePage/PasswordChangePage'));
const PasswordRecoveryPage = loadable(() => import(/* webpackChunkName: "PasswordRecoveryPage" */ '../containers/PasswordRecoveryPage/PasswordRecoveryPage'));
const PasswordResetPage = loadable(() => import(/* webpackChunkName: "PasswordResetPage" */ '../containers/PasswordResetPage/PasswordResetPage'));
const PaymentMethodsPage = loadable(() => import(/* webpackChunkName: "PaymentMethodsPage" */ '../containers/PaymentMethodsPage/PaymentMethodsPage'));
const PremiumPage = loadable(() => import(/* webpackChunkName: "PremiumPage" */ '../containers/PremiumPage/PremiumPage'));
const PremiumWelcomePage = loadable(() => import(/* webpackChunkName: "PremiumWelcomePage" */ '../containers/PremiumPage/PremiumWelcomePage'));
const PrivacyPolicyPage = loadable(() => import(/* webpackChunkName: "PrivacyPolicyPage" */ '../containers/PrivacyPolicyPage/PrivacyPolicyPage'));
const ProfilePage = loadable(() => import(/* webpackChunkName: "ProfilePage" */ '../containers/ProfilePage/ProfilePage'));
const ProfileSettingsPage = loadable(() => import(/* webpackChunkName: "ProfileSettingsPage" */ '../containers/ProfileSettingsPage/ProfileSettingsPage'));
const RequestQuotePage = loadable(() => import(/* webpackChunkName: "RequestQuotePage" */ '../containers/RequestQuotePage/RequestQuotePage'));
const SearchPageWithMap = loadable(() => import(/* webpackChunkName: "SearchPageWithMap" */ /* webpackPrefetch: true */  '../containers/SearchPage/SearchPageWithMap'));
const SearchPageWithGrid = loadable(() => import(/* webpackChunkName: "SearchPageWithGrid" */ /* webpackPrefetch: true */  '../containers/SearchPage/SearchPageWithGrid'));
const StripePayoutPage = loadable(() => import(/* webpackChunkName: "StripePayoutPage" */ '../containers/StripePayoutPage/StripePayoutPage'));
const TermsOfServicePage = loadable(() => import(/* webpackChunkName: "TermsOfServicePage" */ '../containers/TermsOfServicePage/TermsOfServicePage'));
const TransactionPage = loadable(() => import(/* webpackChunkName: "TransactionPage" */ '../containers/TransactionPage/TransactionPage'));
const NoAccessPage = loadable(() => import(/* webpackChunkName: "NoAccessPage" */ '../containers/NoAccessPage/NoAccessPage'));
// HeroDrop: the Translate page (herodrop-kit/STEPS.md step 12)
const TranslatePage = loadable(() => import(/* webpackChunkName: "TranslatePage" */ '../containers/TranslatePage/TranslatePage'));
// HeroDrop: the Customer Service page (questions and answers in config/configHeroDropHelp.js)
const CustomerServicePage = loadable(() => import(/* webpackChunkName: "CustomerServicePage" */ '../containers/CustomerServicePage/CustomerServicePage'));
// CapeSwap: the perks page (the perks are in util/capeswapPerks.js)
const WhyCapeSwapPage = loadable(() => import(/* webpackChunkName: "WhyCapeSwapPage" */ '../containers/WhyCapeSwapPage/WhyCapeSwapPage'));
// CapeSwap: the public "Sell on CapeSwap" page (Rival Radar fixes, round 1)
const SellPage = loadable(() => import(/* webpackChunkName: "SellPage" */ '../containers/SellPage/SellPage'));
// CapeSwap: Seller help (fix #40; questions in config/configCapeSwapSellerHelp.js)
const SellerHelpPage = loadable(() => import(/* webpackChunkName: "SellerHelpPage" */ '../containers/SellerHelpPage/SellerHelpPage'));
// CapeSwap launch basics, Build 4: Seller Protection (words in config/configSellerProtectionWording.js)
const SellerProtectionPage = loadable(() => import(/* webpackChunkName: "SellerProtectionPage" */ '../containers/SellerProtectionPage/SellerProtectionPage'));
const GradingGuidePage = loadable(() => import(/* webpackChunkName: "GradingGuidePage" */ '../containers/GradingGuidePage/GradingGuidePage'));
const HallOfFamePage = loadable(() => import(/* webpackChunkName: "HallOfFamePage" */ '../containers/HallOfFamePage/HallOfFamePage'));
const BadgeGuidePage = loadable(() => import(/* webpackChunkName: "BadgeGuidePage" */ '../containers/BadgeGuidePage/BadgeGuidePage'));
// CapeSwap: "What you can't sell" (fix #39; sections in config/configCapeSwapProhibited.js)
const ProhibitedItemsPage = loadable(() => import(/* webpackChunkName: "ProhibitedItemsPage" */ '../containers/ProhibitedItemsPage/ProhibitedItemsPage'));
// CapeSwap: help for rights owners (copyright agent from the CAPESWAP_COPYRIGHT_AGENT_* settings)
const RightsOwnersPage = loadable(() => import(/* webpackChunkName: "RightsOwnersPage" */ '../containers/RightsOwnersPage/RightsOwnersPage'));
// CapeSwap: the grand opening offer's terms (numbers from config/configMoney.js)
const GrandOpeningTermsPage = loadable(() => import(/* webpackChunkName: "GrandOpeningTermsPage" */ '../containers/GrandOpeningTermsPage/GrandOpeningTermsPage'));

// Styleguide helps you to review current components and develop new ones
const StyleguidePage = loadable(() => import(/* webpackChunkName: "StyleguidePage" */ '../containers/StyleguidePage/StyleguidePage'));

export const ACCOUNT_SETTINGS_PAGES = [
  'ContactDetailsPage',
  'PasswordChangePage',
  'StripePayoutPage',
  'PaymentMethodsPage',
  'ManageAccountPage',
  'ShipFromPage',
  'CapeSwapAlertsPage',
  'CapeSwapFollowingPage',
  'CapeSwapAddressesPage',
  'MembershipPage',
];

// https://en.wikipedia.org/wiki/Universally_unique_identifier#Nil_UUID
const draftId = '00000000-0000-0000-0000-000000000000';
const draftSlug = 'draft';

const RedirectToLandingPage = () => <NamedRedirect name="LandingPage" />;

// HeroDrop: the Translate page opens at configHeroDrop.translatePath when that is an address
// on this site (it starts with one "/"). Otherwise it stays at /translate.
// A page the site already has at the same address keeps that address: it comes first in the list.
const translatePagePath =
  typeof configHeroDrop.translatePath === 'string' && /^\/[^/]/.test(configHeroDrop.translatePath)
    ? configHeroDrop.translatePath
    : '/translate';

// NOTE: Most server-side endpoints are prefixed with /api. Requests to those
// endpoints are indended to be handled in the server instead of the browser and
// they will not render the application. So remember to avoid routes starting
// with /api and if you encounter clashing routes see server/index.js if there's
// a conflicting route defined there.

// Our routes are exact by default.
// See behaviour from Routes.js where Route is created.
const routeConfiguration = (layoutConfig, accessControlConfig) => {
  const isSearchPageWithMap = layoutConfig.searchPage?.variantType === 'map';
  const SearchPage = isSearchPageWithMap ? SearchPageWithMap : SearchPageWithGrid;
  const ListingPage = layoutConfig.listingPage?.variantType === 'carousel' 
    ? ListingPageCarousel 
    : ListingPageCoverPhoto;

  const isPrivateMarketplace = accessControlConfig?.marketplace?.private === true;
  const authForPrivateMarketplace = isPrivateMarketplace ? { auth: true } : {};
  
  return [
    {
      path: '/',
      name: 'LandingPage',
      component: LandingPage,
      loadData: pageDataLoadingAPI.LandingPage.loadData,
    },
    {
      path: '/p/:pageId',
      name: 'CMSPage',
      component: CMSPage,
      loadData: pageDataLoadingAPI.CMSPage.loadData,
    },
    // NOTE: when the private marketplace feature is enabled, the '/s' route is disallowed by the robots.txt resource.
    // If you add new routes that start with '/s*' (e.g. /support), you should add them to the robotsPrivateMarketplace.txt file.
    {
      path: '/s',
      name: 'SearchPage',
      ...authForPrivateMarketplace,
      component: SearchPage,
      loadData: pageDataLoadingAPI.SearchPage.loadData,
      prioritizeLibraryLoading: {
        map: isSearchPageWithMap,
      },
    },
    {
      path: '/s/:listingType',
      name: 'SearchPageWithListingType',
      ...authForPrivateMarketplace,
      component: SearchPage,
      loadData: pageDataLoadingAPI.SearchPage.loadData,
      prioritizeLibraryLoading: {
        map: isSearchPageWithMap,
      },
    },
    {
      path: '/l',
      name: 'ListingBasePage',
      component: RedirectToLandingPage,
    },
    {
      path: '/l/:slug/:id',
      name: 'ListingPage',
      ...authForPrivateMarketplace,
      component: ListingPage,
      loadData: pageDataLoadingAPI.ListingPage.loadData,
      prioritizeLibraryLoading: {
        map: true,
      },
    },
    {
      path: '/l/:slug/:id/make-offer',
      name: 'MakeOfferPage',
      auth: true,
      component: MakeOfferPage,
      loadData: pageDataLoadingAPI.MakeOfferPage.loadData,
    },
    {
      path: '/l/:slug/:id/request-quote',
      name: 'RequestQuotePage',
      auth: true,
      component: RequestQuotePage,
      extraProps: { mode: 'request-quote' },
      loadData: pageDataLoadingAPI.RequestQuotePage.loadData,
    },
    {
      path: '/l/:slug/:id/checkout',
      name: 'CheckoutPage',
      auth: true,
      // HeroDrop: a visitor who is not signed in gets the short "Your details" step first
      authPage: 'CheckoutDetailsPage',
      component: CheckoutPage,
      setInitialValues: pageDataLoadingAPI.CheckoutPage.setInitialValues,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    // HeroDrop: "Your details", the first step of checkout for a visitor who is not signed in.
    // The account is made (or the visitor logs in) here, then checkout goes on to payment.
    {
      path: '/checkout/your-details',
      name: 'CheckoutDetailsPage',
      component: CheckoutDetailsPage,
    },
    // Push payments (redirect): an example how to handle redirect return with push payment methods. Unused by default.
    {
      path: '/l/:slug/:id/checkout/return',
      name: 'CheckoutRedirectReturnPage',
      auth: true,
      component: CheckoutPage,
      extraProps: { mode: 'return-after-redirect' },
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/l/:slug/:id/:variant',
      name: 'ListingPageVariant',
      auth: true,
      authPage: 'LoginPage',
      component: ListingPage,
      loadData: pageDataLoadingAPI.ListingPage.loadData,
      prioritizeLibraryLoading: {
        map: true,
      },
    },
    {
      path: '/l/new',
      name: 'NewListingPage',
      auth: true,
      // CapeSwap (Rival Radar fixes, round 1): a signed-out visitor who clicks Sell anywhere on
      // the site gets the public "Sell on CapeSwap" page first. Its "Start selling" button goes
      // to sign up and then back here. Signed-in members come straight to the sell form.
      authPage: 'SellPage',
      component: () => (
        <NamedRedirect
          name="EditListingPage"
          params={{ slug: draftSlug, id: draftId, type: 'new', tab: 'details' }}
        />
      ),
    },
    {
      path: '/l/:slug/:id/:type/:tab',
      name: 'EditListingPage',
      auth: true,
      component: EditListingPage,
      loadData: pageDataLoadingAPI.EditListingPage.loadData,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/l/:slug/:id/:type/:tab/:returnURLType',
      name: 'EditListingStripeOnboardingPage',
      auth: true,
      component: EditListingPage,
      loadData: pageDataLoadingAPI.EditListingPage.loadData,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },

    // Canonical path should be after the `/l/new` path since they
    // conflict and `new` is not a valid listing UUID.
    {
      path: '/l/:id',
      name: 'ListingPageCanonical',
      ...authForPrivateMarketplace,
      component: ListingPage,
      loadData: pageDataLoadingAPI.ListingPage.loadData,
      prioritizeLibraryLoading: {
        map: true,
      },
    },
    {
      path: '/u',
      name: 'ProfileBasePage',
      component: RedirectToLandingPage,
    },
    {
      path: '/u/:id',
      name: 'ProfilePage',
      ...authForPrivateMarketplace,
      component: ProfilePage,
      loadData: pageDataLoadingAPI.ProfilePage.loadData,
    },
    {
      path: '/u/:id/:variant',
      name: 'ProfilePageVariant',
      auth: true,
      component: ProfilePage,
      loadData: pageDataLoadingAPI.ProfilePage.loadData,
    },
    {
      path: '/profile-settings',
      name: 'ProfileSettingsPage',
      auth: true,
      authPage: 'LoginPage',
      component: ProfileSettingsPage,
    },

    // Note: authenticating with IdP (e.g. Facebook) expects that /login path exists
    // so that in the error case users can be redirected back to the LoginPage
    // In case you change this, remember to update the route in server/api/auth/loginWithIdp.js
    {
      path: '/login',
      name: 'LoginPage',
      component: AuthenticationPage,
      extraProps: { tab: 'login' },
    },
    {
      path: '/signup',
      name: 'SignupPage',
      component: AuthenticationPage,
      extraProps: { tab: 'signup' },
      loadData: pageDataLoadingAPI.AuthenticationPage.loadData,
    },
    {
      path: '/signup/:userType',
      name: 'SignupForUserTypePage',
      component: AuthenticationPage,
      extraProps: { tab: 'signup' },
      loadData: pageDataLoadingAPI.AuthenticationPage.loadData,
    },
    {
      path: '/confirm',
      name: 'ConfirmPage',
      component: AuthenticationPage,
      extraProps: { tab: 'confirm' },
      loadData: pageDataLoadingAPI.AuthenticationPage.loadData,
    },
    {
      path: '/recover-password',
      name: 'PasswordRecoveryPage',
      component: PasswordRecoveryPage,
    },
    {
      path: '/inbox',
      name: 'InboxBasePage',
      auth: true,
      authPage: 'LoginPage',
      component: () => <NamedRedirect name="InboxPage" params={{ tab: 'sales' }} />,
    },
    {
      path: '/inbox/:tab',
      name: 'InboxPage',
      auth: true,
      authPage: 'LoginPage',
      component: InboxPage,
      loadData: pageDataLoadingAPI.InboxPage.loadData,
    },
    {
      path: '/order/:id',
      name: 'OrderDetailsPage',
      auth: true,
      authPage: 'LoginPage',
      component: TransactionPage,
      extraProps: { transactionRole: 'customer' },
      loadData: (params, ...rest) =>
        pageDataLoadingAPI.TransactionPage.loadData({ ...params, transactionRole: 'customer' }, ...rest),
      setInitialValues: pageDataLoadingAPI.TransactionPage.setInitialValues,
    },
    {
      path: '/order/:id/details',
      name: 'OrderDetailsPageRedirect',
      auth: true,
      authPage: 'LoginPage',
      component: props => <NamedRedirect name="OrderDetailsPage" params={{ id: props.params?.id }} />,
    },
    // Klarna at checkout (CHECKOUT_KLARNA): the page Klarna sends the buyer back to. It
    // finishes the order, or offers to try again or to pay with a card. It works whether the
    // switch is on or off, so an order that was started while it was on still ends properly.
    {
      path: '/order/:id/klarna-return',
      name: 'KlarnaReturnPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapKlarnaReturnPage,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/sale/:id',
      name: 'SaleDetailsPage',
      auth: true,
      authPage: 'LoginPage',
      component: TransactionPage,
      extraProps: { transactionRole: 'provider' },
      loadData: pageDataLoadingAPI.TransactionPage.loadData,
    },
    // CapeSwap Send as a gift (22 features, 10): the seller's packing slip, with no prices
    // CapeSwap Pick your heroes (22 features, 24): the one optional screen after sign-up
    {
      path: '/welcome/heroes',
      name: 'PickHeroesPage',
      auth: true,
      authPage: 'LoginPage',
      component: PickHeroesPage,
    },
    {
      path: '/sale/:id/packing-slip',
      name: 'PackingSlipPage',
      auth: true,
      authPage: 'LoginPage',
      component: PackingSlipPage,
    },
    {
      path: '/sale/:id/details',
      name: 'SaleDetailsPageRedirect',
      auth: true,
      authPage: 'LoginPage',
      component: props => <NamedRedirect name="SaleDetailsPage" params={{ id: props.params?.id }} />,
    },
    {
      path: '/listings',
      name: 'ManageListingsPage',
      auth: true,
      authPage: 'LoginPage',
      component: ManageListingsPage,
      loadData: pageDataLoadingAPI.ManageListingsPage.loadData,
    },
    // CapeSwap AI: Edit many listings (bulk edit by sentence). The form shows only while
    // AI_BULK_EDIT_ENABLED is on; Undo for the last change works either way.
    {
      path: '/listings/edit-many',
      name: 'CapeSwapBulkEditPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapBulkEditPage,
    },
    // CapeSwap AI: Shop set up in 1 minute. The questions show only while AI_SHOP_SETUP_ENABLED
    // is on.
    {
      path: '/shop-setup',
      name: 'CapeSwapShopSetupPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapShopSetupPage,
    },
    // CapeSwap Creator codes (22 features, 28): a creator's codes, uses and store credit
    {
      path: '/creator',
      name: 'CapeSwapCreatorPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapCreatorPage,
    },
    // CapeSwap email settings (Cart reminder email, 22 features, 11): the unsubscribe link
    // of an email lands here, so it needs no sign-in
    {
      path: '/email-settings',
      name: 'CapeSwapEmailSettingsPage',
      component: CapeSwapEmailSettingsPage,
    },
    // CapeSwap Shop tools (22 features, Batch 3): a seller's invite link, sales and codes,
    // and bundle settings. Each part shows only while its own feature is switched on.
    {
      path: '/shop-tools',
      name: 'CapeSwapShopToolsPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapShopToolsPage,
    },
    // CapeSwap AI: Import your listings (from the listings file a seller downloads from eBay).
    // Shows only while AI_IMPORT_ENABLED is on.
    {
      path: '/import-listings',
      name: 'CapeSwapEbayImportPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapEbayImportPage,
    },
    // CapeSwap admin page: everything waiting for the owner (listings under review, reports,
    // flagged messages, verified link requests). The server lets only the user IDs in
    // ADMIN_USER_IDS see anything on it. /admin/review is its earlier address and still works.
    {
      path: '/admin',
      name: 'CapeSwapAdminPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapReviewPage,
    },
    {
      path: '/admin/review',
      name: 'CapeSwapReviewPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapReviewPage,
    },
    // CapeSwap Build 8: each switch of the checkout, Price Check, offers and alerts job, and
    // whether it is on. Admins only: the server checks ADMIN_USER_IDS for every request.
    {
      path: '/admin/switches',
      name: 'CapeSwapSwitchesPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapSwitchesPage,
    },
    // CapeSwap sealed item protection (Fix 3): every open claim and return with its evidence.
    // Admins only: the server checks ADMIN_USER_IDS for every request.
    {
      path: '/admin/claims',
      name: 'CapeSwapClaimsAdminPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapClaimsAdminPage,
    },
    // CapeSwap anti-swap round 2, gap 4: one order's evidence for a chargeback answer. Admins
    // only (the server checks); "not found" while ANTI_SWAP_PLUS is off.
    {
      path: '/admin/claims/evidence/:id',
      name: 'CapeSwapEvidenceBundlePage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapEvidenceBundlePage,
    },
    // CapeSwap protection suite: the evidence pack for one bank dispute, ready to send to Stripe.
    // Admins only: the server checks ADMIN_USER_IDS for every request.
    {
      path: '/admin/disputes/:id',
      name: 'CapeSwapDisputePackPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapDisputePackPage,
    },
    // CapeSwap Insurance Report (18): the signed-in owner's collection, ready to print. Shows
    // "not found" while the feature is switched off.
    {
      path: '/collection/insurance-report',
      name: 'InsuranceReportPage',
      auth: true,
      authPage: 'LoginPage',
      component: InsuranceReportPage,
    },
    // CapeSwap Shelf Card (19): print cards for delivered orders, ?orders=id,id. Shows "not
    // found" while the feature is switched off.
    {
      path: '/shelf-cards',
      name: 'ShelfCardPage',
      auth: true,
      authPage: 'LoginPage',
      component: ShelfCardPage,
    },
    // HeroDrop: the listings a signed-in user saved with the heart
    {
      path: '/favorites',
      name: 'FavoriteListingsPage',
      auth: true,
      authPage: 'LoginPage',
      component: FavoriteListingsPage,
      loadData: pageDataLoadingAPI.FavoriteListingsPage.loadData,
    },
    // HeroDrop: the shopping cart. A list of items the visitor plans to buy. It is open to
    // everyone: a visitor who is not signed in has a cart kept in their browser.
    // Every item is still paid for one at a time through the normal checkout.
    {
      path: '/cart',
      name: 'CartPage',
      component: CartPage,
      loadData: pageDataLoadingAPI.CartPage.loadData,
    },
    {
      path: '/account',
      name: 'AccountSettingsPage',
      auth: true,
      authPage: 'LoginPage',
      component: () => <NamedRedirect name="ContactDetailsPage" />,
    },
    {
      path: '/account/contact-details',
      name: 'ContactDetailsPage',
      auth: true,
      authPage: 'LoginPage',
      component: ContactDetailsPage,
      loadData: pageDataLoadingAPI.ContactDetailsPage.loadData,
    },
    // CapeSwap labels, Build 2: the seller's private "Ship from" address ("not found" while
    // CapeSwap labels are off)
    {
      path: '/account/ship-from',
      name: 'ShipFromPage',
      auth: true,
      authPage: 'LoginPage',
      component: ShipFromPage,
      loadData: pageDataLoadingAPI.ShipFromPage.loadData,
    },
    // CapeSwap alerts, Build 7: the member's alerts and what was found for them ("not found"
    // while ALERTS is off)
    {
      path: '/account/alerts',
      name: 'CapeSwapAlertsPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapAlertsPage,
      loadData: pageDataLoadingAPI.CapeSwapAlertsPage.loadData,
    },
    // CapeSwap Follow a seller: the sellers a member follows ("not found" while FOLLOW_SELLERS
    // is off). Everything on it is read in the browser, from the member's own account.
    {
      path: '/account/following',
      name: 'CapeSwapFollowingPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapFollowingPage,
    },
    // Pre-launch fix 4: the member's saved shipping addresses (the address book of faster
    // checkout). "Not found" while CHECKOUT_FAST is off.
    {
      path: '/account/addresses',
      name: 'CapeSwapAddressesPage',
      auth: true,
      authPage: 'LoginPage',
      component: CapeSwapAddressesPage,
    },
    // CapeSwap Premium and Gold: the member's membership, when it renews, what was charged, and
    // "Manage membership" (Stripe's own page). "Not found" while Premium and Gold are both off.
    // Stripe can send a new member here with ?joined=premium-monthly, premium-yearly or gold.
    {
      path: '/account/membership',
      name: 'MembershipPage',
      auth: true,
      authPage: 'LoginPage',
      component: MembershipPage,
    },
    {
      path: '/account/change-password',
      name: 'PasswordChangePage',
      auth: true,
      authPage: 'LoginPage',
      component: PasswordChangePage,
    },
    {
      path: '/account/payments',
      name: 'StripePayoutPage',
      auth: true,
      authPage: 'LoginPage',
      component: StripePayoutPage,
      loadData: pageDataLoadingAPI.StripePayoutPage.loadData,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/account/payments/:returnURLType',
      name: 'StripePayoutOnboardingPage',
      auth: true,
      authPage: 'LoginPage',
      component: StripePayoutPage,
      loadData: pageDataLoadingAPI.StripePayoutPage.loadData,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/account/payment-methods',
      name: 'PaymentMethodsPage',
      auth: true,
      authPage: 'LoginPage',
      component: PaymentMethodsPage,
      loadData: pageDataLoadingAPI.PaymentMethodsPage.loadData,
      prioritizeLibraryLoading: {
        stripe: true,
      },
    },
    {
      path: '/account/manage',
      name: 'ManageAccountPage',
      auth: true,
      authPage: 'LoginPage',
      component: ManageAccountPage,
    },
    {
      path: '/terms-of-service',
      name: 'TermsOfServicePage',
      component: TermsOfServicePage,
      loadData: pageDataLoadingAPI.TermsOfServicePage.loadData,
    },
    {
      path: '/privacy-policy',
      name: 'PrivacyPolicyPage',
      component: PrivacyPolicyPage,
      loadData: pageDataLoadingAPI.PrivacyPolicyPage.loadData,
    },
    {
      path: translatePagePath,
      name: 'TranslatePage',
      component: TranslatePage,
    },
    {
      path: '/customer-service',
      name: 'CustomerServicePage',
      component: CustomerServicePage,
    },
    // CapeSwap Repair Desk (20): "Fix it instead", the repair partners
    // (config/configRepairPartners.js). Shows "not found" while the feature is switched off.
    {
      path: '/repair',
      name: 'RepairPage',
      component: RepairPage,
    },
    // CapeSwap: the public "Sell on CapeSwap" page. Signed-out visitors who click Sell come here.
    {
      path: '/sell',
      name: 'SellPage',
      component: SellPage,
    },
    // CapeSwap: the perks page, opened by "SEE ALL THE PERKS" on the home page
    {
      path: '/why-capeswap',
      name: 'WhyCapeSwapPage',
      component: WhyCapeSwapPage,
    },
    // CapeSwap: Seller help (fix #40), the 15 questions sellers ask most
    {
      path: '/help/sellers',
      name: 'SellerHelpPage',
      component: SellerHelpPage,
    },
    // CapeSwap launch basics, Build 4: Seller Protection. Not found while the build is off.
    {
      path: '/seller-protection',
      name: 'SellerProtectionPage',
      component: SellerProtectionPage,
    },
    // CapeSwap trust rebuild (2-2): the condition grading guide. The page is not found while
    // its switch (gradingGuide in configCapeSwapTrust.js) is off.
    {
      path: '/grading-guide',
      name: 'GradingGuidePage',
      component: GradingGuidePage,
    },
    // CapeSwap trust rebuild (6-3): the Hall of Fame (Legends). Not found while the "ranks"
    // switch in configCapeSwapTrust.js is off.
    {
      path: '/hall-of-fame',
      name: 'HallOfFamePage',
      component: HallOfFamePage,
    },
    // CapeSwap trust rebuild (6-1): the badge guide (seller badges, buyer badges, ranks). Not
    // found while the "badgeGuide" switch in configCapeSwapTrust.js is off.
    {
      path: '/badges',
      name: 'BadgeGuidePage',
      component: BadgeGuidePage,
    },
    // CapeSwap: "What you can't sell" (fix #39). The listing editor's first step links here.
    {
      path: '/prohibited-items',
      name: 'ProhibitedItemsPage',
      component: ProhibitedItemsPage,
    },
    // CapeSwap: how a brand or copyright owner reports a listing
    {
      path: '/help/rights-owners',
      name: 'RightsOwnersPage',
      component: RightsOwnersPage,
    },
    // CapeSwap: the grand opening offer's terms. Every mention of the offer links here.
    {
      path: '/grand-opening-terms',
      name: 'GrandOpeningTermsPage',
      component: GrandOpeningTermsPage,
    },
    // HeroDrop Premium: the membership page, and the "thank you" page Stripe sends a new member
    // back to. Both exist only while Premium is switched on in config/configHeroDropPremium.js.
    // While it is off their addresses give the normal "page not found" page, and every link
    // to them is left out.
    ...(isPremiumOn()
      ? [
          {
            path: getPremiumPagePath(),
            name: 'PremiumPage',
            component: PremiumPage,
          },
          {
            path: getPremiumWelcomePath(),
            name: 'PremiumWelcomePage',
            component: PremiumWelcomePage,
          },
        ]
      : []),
    {
      path: '/styleguide',
      name: 'Styleguide',
      ...authForPrivateMarketplace,
      component: StyleguidePage,
    },
    {
      path: '/styleguide/g/:group',
      name: 'StyleguideGroup',
      ...authForPrivateMarketplace,
      component: StyleguidePage,
    },
    {
      path: '/styleguide/c/:component',
      name: 'StyleguideComponent',
      ...authForPrivateMarketplace,
      component: StyleguidePage,
    },
    {
      path: '/styleguide/c/:component/:example',
      name: 'StyleguideComponentExample',
      ...authForPrivateMarketplace,
      component: StyleguidePage,
    },
    {
      path: '/styleguide/c/:component/:example/raw',
      name: 'StyleguideComponentExampleRaw',
      ...authForPrivateMarketplace,
      component: StyleguidePage,
      extraProps: { raw: true },
    },
    {
      path: '/no-:missingAccessRight',
      name: 'NoAccessPage',
      component: NoAccessPage,
    },
    {
      path: '/notfound',
      name: 'NotFoundPage',
      component: props => <NotFoundPage {...props} />,
    },

    // Do not change this path!
    //
    // The API expects that the application implements /reset-password endpoint
    {
      path: '/reset-password',
      name: 'PasswordResetPage',
      component: PasswordResetPage ,
    },

    // Do not change this path!
    //
    // The API expects that the application implements /verify-email endpoint
    {
      path: '/verify-email',
      name: 'EmailVerificationPage',
      auth: true,
      authPage: 'LoginPage',
      component: EmailVerificationPage,
      loadData: pageDataLoadingAPI.EmailVerificationPage.loadData,
    },
    // Do not change this path!
    //
    // The API expects that the application implements /preview endpoint
    {
      path: '/preview',
      name: 'PreviewResolverPage',
      component: PreviewResolverPage ,
    },
  ];
};

export default routeConfiguration;
