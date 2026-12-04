import React from 'react';
import loadable from '@loadable/component';

import { bool, object } from 'prop-types';
import { compose } from 'redux';
import { connect } from 'react-redux';

import { camelize } from '../../util/string';
import { propTypes } from '../../util/types';

import FallbackPage from './FallbackPage';
import { ASSET_NAME } from './LandingPage.duck';
import { fetchFeaturedListings } from '../../ducks/featuredListings.duck';
import { getListingsById } from '../../ducks/marketplaceData.duck';
import { getFeaturedListingsProps } from '../../util/data';
import { isGrandOpeningPromoOn } from '../../util/heroDropPromo';

const PageBuilder = loadable(() =>
  import(/* webpackChunkName: "PageBuilder" */ '../PageBuilder/PageBuilder')
);

// Keep these two the same as SECTION_ID_HERO and SECTION_ID_GRAND_OPENING in
// PageBuilder/SectionBuilder/SectionBuilder.js
const SECTION_ID_HERO = 'hero';
const SECTION_ID_GRAND_OPENING = 'grand-opening';

/**
 * HeroDrop grand opening offer: while the offer is on, the home page gets the grand opening
 * block near its top. The site draws that block itself from config/heroDropPromo.js, so
 * nothing has to be set up in Console.
 *
 * The block goes right after the section with the ID "hero". Without such a section it goes
 * after the first section when that one is a "hero" type section, and first otherwise.
 * If Console already has a section with the ID "grand-opening", the block is drawn in that
 * section's place instead and nothing is added.
 *
 * @param {Object?} pageData the home page content from Console
 * @param {boolean} promoIsOn true while the offer is on
 * @returns {Object?} the same content, with the block's place added when needed
 */
export const withGrandOpeningSection = (pageData, promoIsOn) => {
  const sections = pageData?.sections;
  const hasPlace = sections?.some(s => s.sectionId === SECTION_ID_GRAND_OPENING);
  if (!promoIsOn || !Array.isArray(sections) || sections.length === 0 || hasPlace) {
    return pageData;
  }

  const place = {
    sectionType: 'heroDropGrandOpening',
    sectionId: SECTION_ID_GRAND_OPENING,
    sectionName: 'Grand opening offer',
  };
  const heroIndex = sections.findIndex(s => s.sectionId === SECTION_ID_HERO);
  const firstIsHeroType = sections[0]?.sectionType === 'hero';
  const at = heroIndex >= 0 ? heroIndex + 1 : firstIsHeroType ? 1 : 0;
  return { ...pageData, sections: [...sections.slice(0, at), place, ...sections.slice(at)] };
};

export const LandingPageComponent = props => {
  const { pageAssetsData, inProgress, error } = props;

  return (
    <PageBuilder
      pageAssetsData={withGrandOpeningSection(
        pageAssetsData?.[camelize(ASSET_NAME)]?.data,
        isGrandOpeningPromoOn()
      )}
      inProgress={inProgress}
      error={error}
      fallbackPage={<FallbackPage error={error} />}
      featuredListings={getFeaturedListingsProps(camelize(ASSET_NAME), props)}
    />
  );
};

LandingPageComponent.propTypes = {
  pageAssetsData: object,
  inProgress: bool,
  error: propTypes.error,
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
const LandingPage = compose(
  connect(
    mapStateToProps,
    mapDispatchToProps
  )
)(LandingPageComponent);

export default LandingPage;
