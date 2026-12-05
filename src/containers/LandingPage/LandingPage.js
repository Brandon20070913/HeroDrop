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
import { isPremiumOn } from '../../util/heroDropPremium';

const PageBuilder = loadable(() =>
  import(/* webpackChunkName: "PageBuilder" */ '../PageBuilder/PageBuilder')
);

// Keep these the same as SECTION_ID_NEWS, SECTION_ID_HERO, SECTION_ID_GRAND_OPENING,
// SECTION_ID_TILES, SECTION_TYPE_TILES_PLACE and SECTION_ID_PREMIUM in
// PageBuilder/SectionBuilder/SectionBuilder.js
const SECTION_ID_NEWS = 'news';
const SECTION_ID_HERO = 'hero';
const SECTION_ID_GRAND_OPENING = 'grand-opening';
const SECTION_ID_TILES = 'tiles';
const SECTION_TYPE_TILES_PLACE = 'heroDropTiles';
const SECTION_ID_PREMIUM = 'premium';
// The "Premium picks" shelf: a "Listings" section the owner adds in Console with this Section ID
const SECTION_ID_PREMIUM_PICKS = 'premium-picks';

const hasSections = pageData => Array.isArray(pageData?.sections) && pageData.sections.length > 0;

/**
 * HeroDrop: the home page no longer draws the template's big dark "Hero" section with its
 * search box. The news slider has its place.
 *
 * A "Hero" type section is only drawn when its Section ID in Console is "hero": that one is
 * the cream "Suit up your shelf." panel. Any other "Hero" type section is left out.
 *
 * @param {Object?} pageData the home page content from Console
 * @returns {Object?} the same content, without the old hero section
 */
export const withoutOldHero = pageData => {
  if (!hasSections(pageData)) {
    return pageData;
  }
  const kept = pageData.sections.filter(
    s => !(s?.sectionType === 'hero' && s?.sectionId !== SECTION_ID_HERO)
  );
  return kept.length === pageData.sections.length ? pageData : { ...pageData, sections: kept };
};

/**
 * HeroDrop news slider: the home page gets the slider as its first section, right under the
 * Guarantee strip. Nothing has to be set up in Console for that: the slider then shows the
 * starter slides from config/configHeroDropNews.js.
 *
 * If Console has a section with the ID "news", the slider is drawn in that section's place
 * instead, with that section's blocks as its slides, and nothing is added.
 *
 * @param {Object?} pageData the home page content from Console
 * @returns {Object?} the same content, with the slider's place added when needed
 */
export const withNewsSection = pageData => {
  const sections = pageData?.sections;
  // An empty list still gets the slider: the home page should never be blank.
  if (!Array.isArray(sections) || sections.some(s => s?.sectionId === SECTION_ID_NEWS)) {
    return pageData;
  }
  const place = {
    sectionType: 'heroDropNews',
    sectionId: SECTION_ID_NEWS,
    sectionName: 'News slider',
  };
  return { ...pageData, sections: [place, ...sections] };
};

/**
 * HeroDrop grand opening offer: while the offer is on, the home page gets the grand opening
 * block near its top. The site draws that block itself from config/heroDropPromo.js, so
 * nothing has to be set up in Console.
 *
 * The block goes right after the section with the ID "hero". Without such a section it goes
 * right after the news slider (the section with the ID "news"), and first on a page that has
 * neither. If Console already has a section with the ID "grand-opening", the block is drawn in
 * that section's place instead and nothing is added.
 *
 * @param {Object?} pageData the home page content from Console
 * @param {boolean} promoIsOn true while the offer is on
 * @returns {Object?} the same content, with the block's place added when needed
 */
export const withGrandOpeningSection = (pageData, promoIsOn) => {
  const sections = pageData?.sections;
  const hasPlace = sections?.some(s => s?.sectionId === SECTION_ID_GRAND_OPENING);
  if (!promoIsOn || !hasSections(pageData) || hasPlace) {
    return pageData;
  }

  const place = {
    sectionType: 'heroDropGrandOpening',
    sectionId: SECTION_ID_GRAND_OPENING,
    sectionName: 'Grand opening offer',
  };
  const heroIndex = sections.findIndex(s => s?.sectionId === SECTION_ID_HERO);
  const newsIndex = sections.findIndex(s => s?.sectionId === SECTION_ID_NEWS);
  const at = heroIndex >= 0 ? heroIndex + 1 : newsIndex >= 0 ? newsIndex + 1 : 0;
  return { ...pageData, sections: [...sections.slice(0, at), place, ...sections.slice(at)] };
};

/**
 * HeroDrop universe tiles: the home page gets the colored tile row (MARVEL, DC and so on) right
 * under the grand opening block. Nothing has to be set up in Console for that: the row reads the
 * universes from the "Universe" listing field.
 *
 * The row goes right after the section with the ID "grand-opening". While the offer is off it
 * goes after "hero", or else after "news", and first on a page that has none of them.
 * If Console already has a section with the ID "tiles", nothing is added: that section is the
 * tile row, with its own blocks as tiles.
 *
 * @param {Object?} pageData the home page content, with the other HeroDrop places already added
 * @returns {Object?} the same content, with the tile row's place added when needed
 */
export const withTilesSection = pageData => {
  const sections = pageData?.sections;
  if (!hasSections(pageData) || sections.some(s => s?.sectionId === SECTION_ID_TILES)) {
    return pageData;
  }

  const place = {
    sectionType: SECTION_TYPE_TILES_PLACE,
    sectionId: SECTION_ID_TILES,
    sectionName: 'Universe tiles',
  };
  const indexOf = id => sections.findIndex(s => s?.sectionId === id);
  const after = [SECTION_ID_GRAND_OPENING, SECTION_ID_HERO, SECTION_ID_NEWS]
    .map(indexOf)
    .find(index => index >= 0);
  const at = after >= 0 ? after + 1 : 0;
  return { ...pageData, sections: [...sections.slice(0, at), place, ...sections.slice(at)] };
};

/**
 * HeroDrop Premium: while Premium is switched on, the home page gets the dark Premium panel
 * directly under the New listings shelf. The site writes the panel itself from
 * config/configHeroDropPremium.js, so nothing has to be set up in Console for it.
 *
 * The New listings shelf is the first "Listings" section that shows the newest listings. If the
 * page has none, the panel goes under the first "Listings" section of any kind, or else under
 * the universe tiles (then the grand opening block, the cream panel, the slider), and last on a
 * page that has none of those.
 * If Console already has a section with the ID "premium", nothing is added: that section is the
 * panel's place.
 *
 * @param {Object?} pageData the home page content, with the other HeroDrop places already added
 * @param {boolean} premiumIsOn true while Premium is switched on
 * @returns {Object?} the same content, with the panel's place added when needed
 */
export const withPremiumSection = (pageData, premiumIsOn) => {
  const sections = pageData?.sections;
  const hasPlace = sections?.some(s => s?.sectionId === SECTION_ID_PREMIUM);
  if (!premiumIsOn || !hasSections(pageData) || hasPlace) {
    return pageData;
  }

  const place = {
    sectionType: 'heroDropPremium',
    sectionId: SECTION_ID_PREMIUM,
    sectionName: 'HeroDrop Premium',
  };
  // The "Premium picks" shelf is not counted: it follows the panel, not the other way round
  const isShelf = s => s?.sectionType === 'listings' && s?.sectionId !== SECTION_ID_PREMIUM_PICKS;
  const indexOf = id => sections.findIndex(s => s?.sectionId === id);
  const after = [
    sections.findIndex(s => isShelf(s) && s.listingSelection === 'newest'),
    sections.findIndex(isShelf),
    ...[SECTION_ID_TILES, SECTION_ID_GRAND_OPENING, SECTION_ID_HERO, SECTION_ID_NEWS].map(indexOf),
  ].find(index => index >= 0);
  const at = after >= 0 ? after + 1 : sections.length;
  return { ...pageData, sections: [...sections.slice(0, at), place, ...sections.slice(at)] };
};

/**
 * HeroDrop Premium: the "Premium picks" shelf. The owner adds it in Console as a "Listings"
 * section with the Section ID "premium-picks", showing the listings he picked by hand.
 * Wherever it sits in Console, the site draws it right under the Premium panel. While Premium
 * is switched off the shelf is left out, like everything else about Premium.
 * It is an ordinary "Listings" section, so it looks like the other shelves, and it hides itself
 * while it has no listings.
 *
 * @param {Object?} pageData the home page content, with the Premium panel's place already added
 * @param {boolean} premiumIsOn true while Premium is switched on
 * @returns {Object?} the same content, with the shelf moved or left out
 */
export const withPremiumPicksSection = (pageData, premiumIsOn) => {
  const sections = pageData?.sections;
  const isPicks = s => s?.sectionId === SECTION_ID_PREMIUM_PICKS;
  if (!Array.isArray(sections) || !sections.some(isPicks)) {
    return pageData;
  }

  const picks = sections.find(isPicks);
  const others = sections.filter(s => !isPicks(s));
  if (!premiumIsOn) {
    return { ...pageData, sections: others };
  }

  const panelAt = others.findIndex(s => s?.sectionId === SECTION_ID_PREMIUM);
  if (panelAt < 0) {
    // No panel on this page: the shelf stays where Console has it
    return pageData;
  }
  return {
    ...pageData,
    sections: [...others.slice(0, panelAt + 1), picks, ...others.slice(panelAt + 1)],
  };
};

/**
 * Everything HeroDrop does to the home page content from Console, in order: the old dark hero
 * is left out, the news slider gets its place at the top, the grand opening block gets its
 * place while the offer is on, the universe tiles get theirs under it, the Premium panel gets
 * its place under the New listings shelf while Premium is on, and the "Premium picks" shelf
 * goes right under the panel.
 *
 * @param {Object?} pageData the home page content from Console
 * @param {boolean} promoIsOn true while the grand opening offer is on
 * @param {boolean?} premiumIsOn true while Premium is switched on
 * @returns {Object?} the content the home page draws
 */
export const withHomeSections = (pageData, promoIsOn, premiumIsOn = false) =>
  withPremiumPicksSection(
    withPremiumSection(
      withTilesSection(
        withGrandOpeningSection(withNewsSection(withoutOldHero(pageData)), promoIsOn)
      ),
      premiumIsOn
    ),
    premiumIsOn
  );

export const LandingPageComponent = props => {
  const { pageAssetsData, inProgress, error } = props;

  return (
    <PageBuilder
      pageAssetsData={withHomeSections(
        pageAssetsData?.[camelize(ASSET_NAME)]?.data,
        isGrandOpeningPromoOn(),
        isPremiumOn()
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
