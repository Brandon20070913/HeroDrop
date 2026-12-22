import React from 'react';
import loadable from '@loadable/component';

import { bool, object } from 'prop-types';
import { compose } from 'redux';
import { connect } from 'react-redux';
import { withRouter } from 'react-router-dom';

import { fetchFeaturedListings } from '../../ducks/featuredListings.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';
import { getFeaturedListingsProps } from '../../util/data';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { useReliability } from '../../util/capeswapSellerReliability';
import configSellerReliability from '../../config/configSellerReliability';
import configHeroDropPolicy from '../../config/configHeroDropPolicy';
import configSellerProtectionWording from '../../config/configSellerProtectionWording';
import { useSelector } from 'react-redux';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { protectionOf } from '../../ducks/capeswapProtection.duck';
import { returnsChanges } from '../../config/configAntiScamWording';
import { returnsDraft } from '../../config/configProtectionSuiteWording';
import {
  hasPlaceholder,
  withArticlePart,
  withLostOrBroken,
  withPageChanges,
} from '../../util/capeswapSellerProtectionCore';

import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';
const PageBuilder = loadable(() =>
  import(/* webpackChunkName: "PageBuilder" */ '../PageBuilder/PageBuilder')
);

export const CMSPageComponent = props => {
  const { params, pageAssetsData, inProgress, error } = props;
  const pageId = params.pageId || props.pageId;
  // CapeSwap launch basics, Build 4: "Lost or broken in shipping" on the Shipping rules page.
  // While its words are still a placeholder, the page tells search engines not to list it.
  const lostOrBrokenOn = useLaunchBasic('sellerProtection');
  // Seller reliability, Build 1: the DRAFT "Late shipping" part, only while Build 1 is on
  const lateShippingOn = useReliability('lateShipping');
  // Sealed item protection: the "Lost or broken" part with the new refund rule while it is on
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2 (ANTI_SWAP_PLUS): the Returns page's $150 rules and original photos
  const antiSwapOn = sealedSettings.antiSwap === true;
  // Anti-scam layers 1 and 4 (TODO: Brandon + lawyer review before prod)
  const antiScamReturns = returnsChanges(useSelector(antiScamOf));
  // Protection suite: DRAFT — CHECK WITH LAWYER, only while PROTECT_DRAFT_WORDING is on
  const suiteReturns = returnsDraft(useSelector(protectionOf));
  const wording = configSellerProtectionWording.wordingFor(sealedOn);

  if (!inProgress && error?.status === 404) {
    return <NotFoundPage staticContext={props.staticContext} />;
  }

  const pageData = pageAssetsData?.[pageId]?.data;
  const isShippingRules = !!pageId && pageId === configHeroDropPolicy.pages?.shipping;
  const shownData =
    lostOrBrokenOn && isShippingRules && pageData ? withLostOrBroken(pageData, wording) : pageData;
  const noIndexMaybe =
    shownData !== pageData && hasPlaceholder(wording.lostOrBroken) ? { noIndex: true } : {};
  const withLate =
    lateShippingOn && isShippingRules && shownData
      ? withArticlePart(
          shownData,
          configSellerReliability.wording?.lateShipping?.shippingRules,
          'late-shipping'
        )
      : shownData;

  // TODO: Brandon + lawyer review before prod (configSellerProtectionWording.antiSwapReturns)
  const isReturns = !!pageId && pageId === configHeroDropPolicy.pages?.returns;
  const withAntiSwap =
    antiSwapOn && isReturns && withLate
      ? withPageChanges(withLate, configSellerProtectionWording.antiSwapReturns)
      : withLate;
  const withAntiScam =
    antiScamReturns && isReturns && withAntiSwap
      ? withPageChanges(withAntiSwap, antiScamReturns)
      : withAntiSwap;

  const showsDraft = isReturns && !!withAntiScam && !!suiteReturns;

  return (
    <PageBuilder
      pageAssetsData={showsDraft ? withPageChanges(withAntiScam, suiteReturns) : withAntiScam}
      inProgress={inProgress}
      schemaType="Article"
      featuredListings={getFeaturedListingsProps(pageId, props)}
      {...noIndexMaybe}
      {...(showsDraft ? { noIndex: true } : {})}
    />
  );
};

CMSPageComponent.propTypes = {
  pageAssetsData: object,
  inProgress: bool,
};

const mapStateToProps = state => {
  const { pageAssetsData, inProgress, error } = state.hostedAssets || {};
  const featuredListingData = state.featuredListings || {};

  const getListingEntitiesById = listingIds => getListingsById(state, listingIds);

  return { pageAssetsData, featuredListingData, getListingEntitiesById, inProgress, error };
};

const mapDispatchToProps = dispatch => ({
  onFetchFeaturedListings: (sectionId, parentPage, listingImageConfig, allSections) =>
    dispatch(fetchFeaturedListings({ sectionId, parentPage, listingImageConfig, allSections })),
});

// Note: it is important that the withRouter HOC is **outside** the
// connect HOC, otherwise React Router won't rerender any Route
// components since connect implements a shouldComponentUpdate
// lifecycle hook.
//
// See: https://github.com/ReactTraining/react-router/issues/4671
const CMSPage = compose(
  withRouter,
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(CMSPageComponent);

export default CMSPage;
