import React from 'react';
import loadable from '@loadable/component';

import { bool, object, string } from 'prop-types';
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
import configHomeSections from '../../config/configHomeSections';
import { useConfiguration } from '../../context/configurationContext';
import { useIntl } from '../../util/reactIntl';
import { buyingOpensInState, isBuyingClosedInState } from '../../util/capeswapLaunchMode';
import { homeSharing } from '../../util/capeswapSharePreview';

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
const SECTION_ID_CAPESWAP_HERO = 'capeswap-hero';
// The "Premium picks" shelf: a "Listings" section the owner adds in Console with this Section ID
const SECTION_ID_PREMIUM_PICKS = 'premium-picks';

// CapeSwap home sections, in the order they are shown. The site draws them itself; their
// settings are in config/configHomeSections.js ("key" is the name of each one's on/off switch
// there). Keep the IDs the same as in PageBuilder/SectionBuilder/SectionBuilder.js.
//
// Since the "50 fixes" job (#2) Picked For You is a tab of Fresh Drops (switch: pickedForYou).
// Build Your Collection is its own section again, right before Join the CapeSwap Crew, as it was
// before that job (the owner asked for it back on 2026-12-10).
export const CAPESWAP_HOME_SECTIONS = [
  {
    key: 'freshDrops',
    sectionId: 'fresh-drops',
    sectionType: 'capeswapFreshDrops',
    sectionName: 'Fresh Drops',
  },
  // CapeSwap Follow a seller (FOLLOW_SELLERS): new listings from the sellers a signed-in
  // member follows. It draws nothing for anyone else, and nothing while the switch is off.
  {
    key: 'followedSellers',
    sectionId: 'followed-sellers',
    sectionType: 'capeswapFollowedSellers',
    sectionName: 'From sellers you follow',
  },
  {
    key: 'collectForLess',
    sectionId: 'collect-for-less',
    sectionType: 'capeswapCollectForLess',
    sectionName: 'Collect For Less',
  },
  {
    key: 'whyCapeSwap',
    sectionId: 'why-capeswap',
    sectionType: 'capeswapWhyCapeSwap',
    sectionName: 'Why Collectors Pick CapeSwap',
  },
  // CapeSwap Shelf shot reviews (22 features, 22): buyers' approved shelf photos. The row
  // stays hidden until there are 4 of them.
  {
    key: 'freshOnShelves',
    sectionId: 'fresh-on-shelves',
    sectionType: 'capeswapFreshOnShelves',
    sectionName: 'Fresh on shelves',
  },
  {
    key: 'foundingSellers',
    sectionId: 'founding-sellers',
    sectionType: 'capeswapFoundingSellers',
    sectionName: 'Founding sellers',
  },
  {
    key: 'buildYourCollection',
    sectionId: 'build-your-collection',
    sectionType: 'capeswapBuildYourCollection',
    sectionName: 'Build Your Collection',
  },
  {
    key: 'crew',
    sectionId: 'capeswap-crew',
    sectionType: 'capeswapCrew',
    sectionName: 'Join the CapeSwap Crew',
  },
];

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
 * HeroDrop news slider: the home page gets the slider as its very first section, right under
 * the header and the shop menu (above the CapeSwap hero). Nothing has to be set up in Console
 * for that: the slider then shows the starter slides from config/configHeroDropNews.js.
 *
 * If Console has a section with the ID "news", the slider is drawn in that section's place
 * instead, with that section's blocks as its slides, and nothing is added.
 *
 * Fix #1 of the "50 fixes" job had taken the slider off the home page; the owner asked for it
 * back on 2026-12-10. Its switch is sections.news in config/configHomeSections.js.
 *
 * @param {Object?} pageData the home page content, with every other place already added
 * @param {boolean} newsIsOn the slider's switch
 * @returns {Object?} the same content, with the slider's place added when needed
 */
export const withNewsSection = (pageData, newsIsOn = true) => {
  const sections = pageData?.sections;
  // An empty list still gets the slider: the home page should never be blank.
  if (
    !newsIsOn ||
    !Array.isArray(sections) ||
    sections.some(s => s?.sectionId === SECTION_ID_NEWS)
  ) {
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
 * CapeSwap home sections: the block of sections under the universe tiles, in this order:
 * Fresh Drops (in place of the New listings shelf), Collect For Less, Why Collectors Pick
 * CapeSwap, the Premium panel and the "Premium picks" shelf while Premium is on, Fresh on
 * shelves, Founding sellers, Build Your Collection, then Join the CapeSwap Crew. (The grand opening block moves in right under Fresh Drops afterwards:
 * withGrandOpeningUnderFreshDrops.)
 *
 * The block goes where Console has the New listings shelf (the first "Listings" section that
 * shows the newest listings), or else right after the slider, the cream panel, the grand
 * opening block and the tiles. Every other Console section keeps its own order: the ones above
 * that place stay above the block, the ones below it come after the block.
 *
 * A section switched off in config/configHomeSections.js is left out. With Fresh Drops off, the
 * New listings shelf from Console stays at the top of the block. A Console section with one of
 * the block's IDs is used as that section's place.
 *
 * @param {Object?} pageData the home page content, with the slider, the grand opening block and
 *   the tiles already added
 * @param {boolean} premiumIsOn true while Premium is switched on
 * @param {Object?} switches the on/off switches from configHomeSections.js
 * @returns {Object?} the content the home page draws
 */
export const withCapeSwapSections = (pageData, premiumIsOn, switches = {}) => {
  if (!hasSections(pageData)) {
    return pageData;
  }
  const sections = pageData.sections;
  const isOn = key => switches?.[key] !== false;
  const withId = id => sections.find(s => s?.sectionId === id);
  const isPicks = s => s?.sectionId === SECTION_ID_PREMIUM_PICKS;
  const isNewestShelf = s =>
    s?.sectionType === 'listings' && s?.listingSelection === 'newest' && !isPicks(s);
  const blockIds = [
    ...CAPESWAP_HOME_SECTIONS.map(d => d.sectionId),
    SECTION_ID_PREMIUM,
    SECTION_ID_PREMIUM_PICKS,
  ];
  const isInBlock = s => blockIds.includes(s?.sectionId);

  // Where the block goes
  const shelfAt = sections.findIndex(isNewestShelf);
  const topAt = Math.max(
    ...[SECTION_ID_NEWS, SECTION_ID_HERO, SECTION_ID_GRAND_OPENING, SECTION_ID_TILES].map(id =>
      sections.findIndex(s => s?.sectionId === id)
    )
  );
  const splitAt = shelfAt >= 0 ? shelfAt : topAt + 1;
  const before = sections.slice(0, splitAt).filter(s => !isInBlock(s));
  const after = sections.slice(splitAt).filter(s => !isInBlock(s) && s !== sections[shelfAt]);

  const placeOf = def =>
    withId(def.sectionId) || {
      sectionType: def.sectionType,
      sectionId: def.sectionId,
      sectionName: def.sectionName,
    };
  const [freshDrops, ...others] = CAPESWAP_HOME_SECTIONS;
  const first = isOn(freshDrops.key)
    ? [placeOf(freshDrops)]
    : shelfAt >= 0
    ? [sections[shelfAt]]
    : [];
  const premium = premiumIsOn
    ? [
        withId(SECTION_ID_PREMIUM) || {
          sectionType: 'heroDropPremium',
          sectionId: SECTION_ID_PREMIUM,
          sectionName: 'HeroDrop Premium',
        },
        ...sections.filter(isPicks),
      ]
    : [];
  const rest = others.filter(def => isOn(def.key)).map(placeOf);
  // The Premium panel comes after Why Collectors Pick CapeSwap (or after Fresh Drops when that
  // section is off): first the shop, then what CapeSwap offers.
  const whyAt = rest.findIndex(s => s.sectionId === 'why-capeswap');
  const block =
    whyAt >= 0
      ? [...first, ...rest.slice(0, whyAt + 1), ...premium, ...rest.slice(whyAt + 1)]
      : [...first, ...premium, ...rest];

  return { ...pageData, sections: [...before, ...block, ...after] };
};

/**
 * CapeSwap: the big grand opening block sits right under Fresh Drops, so the first thing on the
 * page is the hero and the shop, not an offer. The slim top bar already names the offer.
 *
 * Without Fresh Drops (switched off), the block goes right under the New listings shelf from
 * Console. With neither, it stays where it was.
 *
 * @param {Object?} pageData the home page content, with every other place already added
 * @returns {Object?} the same content, with the block moved
 */
export const withGrandOpeningUnderFreshDrops = pageData => {
  if (!hasSections(pageData)) {
    return pageData;
  }
  const sections = pageData.sections;
  const block = sections.find(s => s?.sectionId === SECTION_ID_GRAND_OPENING);
  if (!block) {
    return pageData;
  }
  const rest = sections.filter(s => s !== block);
  const isNewestShelf = s =>
    s?.sectionType === 'listings' &&
    s?.listingSelection === 'newest' &&
    s?.sectionId !== SECTION_ID_PREMIUM_PICKS;
  const freshDropsAt = rest.findIndex(s => s?.sectionId === CAPESWAP_HOME_SECTIONS[0].sectionId);
  const anchorAt = freshDropsAt >= 0 ? freshDropsAt : rest.findIndex(isNewestShelf);
  if (anchorAt < 0) {
    return pageData;
  }
  return {
    ...pageData,
    sections: [...rest.slice(0, anchorAt + 1), block, ...rest.slice(anchorAt + 1)],
  };
};

/**
 * CapeSwap hero (fix #8 of the "50 fixes" job): the home page starts with the CapeSwap hero
 * (headline, line, trust points, "Start selling" and "Browse listings"). The site draws it itself.
 *
 * Since Rival Radar finding 9 the hero is the news slider's first slide (SectionNews.js), so while
 * the slider is on the page gets no hero section of its own: the same headline would show twice.
 * With the slider off the hero is its own section, first on the page; a Console section with the
 * ID "capeswap-hero" is used as its place instead, wherever Console has it.
 *
 * Either way the cream panel (a Console section with the ID "hero") is left out while the hero is
 * on, so the page never has two heroes. With the switch off (config/configHomeSections.js,
 * sections.hero) nothing changes.
 *
 * @param {Object?} pageData the home page content, with the other CapeSwap places added
 * @param {boolean} heroIsOn the hero switch
 * @param {boolean} newsIsOn the news slider's switch
 * @returns {Object?} the same content, with the hero's place first while the slider is off
 */
export const withCapeSwapHero = (pageData, heroIsOn = true, newsIsOn = false) => {
  if (!heroIsOn || !hasSections(pageData)) {
    return pageData;
  }
  const sections = pageData.sections.filter(s => s?.sectionId !== SECTION_ID_HERO);
  if (newsIsOn) {
    return {
      ...pageData,
      sections: sections.filter(s => s?.sectionId !== SECTION_ID_CAPESWAP_HERO),
    };
  }
  if (sections.some(s => s?.sectionId === SECTION_ID_CAPESWAP_HERO)) {
    return { ...pageData, sections };
  }
  const place = {
    sectionType: 'capeswapHero',
    sectionId: SECTION_ID_CAPESWAP_HERO,
    sectionName: 'CapeSwap hero',
  };
  return { ...pageData, sections: [place, ...sections] };
};

/**
 * Everything the site does to the home page content from Console, in order: the old dark hero
 * is left out, the grand opening block gets a place while the offer is on, the universe tiles
 * get theirs, the CapeSwap sections (with the Premium panel under Why CapeSwap) come after that,
 * the grand opening block moves right under Fresh Drops, and last the news slider goes at the very
 * top, with the CapeSwap hero as its first slide.
 *
 * @param {Object?} pageData the home page content from Console
 * @param {boolean} promoIsOn true while the grand opening offer is on
 * @param {boolean?} premiumIsOn true while Premium is switched on
 * @param {Object?} switches the on/off switches from config/configHomeSections.js
 * @returns {Object?} the content the home page draws
 */
export const withHomeSections = (
  pageData,
  promoIsOn,
  premiumIsOn = false,
  switches = configHomeSections.sections
) =>
  withNewsSection(
    withCapeSwapHero(
      withGrandOpeningUnderFreshDrops(
        withCapeSwapSections(
          withTilesSection(withGrandOpeningSection(withoutOldHero(pageData), promoIsOn)),
          premiumIsOn,
          switches
        )
      ),
      switches?.hero !== false,
      switches?.news !== false
    ),
    switches?.news !== false
  );

export const LandingPageComponent = props => {
  const { pageAssetsData, inProgress, error, buyingClosed, buyingOpens } = props;
  const intl = useIntl();
  const config = useConfiguration();
  // CapeSwap link preview: the title and description a shared home page link shows follow
  // LAUNCH_MODE, with the CapeSwap logo picture (src/util/capeswapSharePreview.js). They win over
  // Console's "SEO and social sharing" fields. The tab title and the SEO description stay Console's.
  const socialSharing = homeSharing(intl, config?.marketplaceRootURL, {
    buyingClosed,
    buyingOpens,
  });

  return (
    <PageBuilder
      pageAssetsData={withHomeSections(
        pageAssetsData?.[camelize(ASSET_NAME)]?.data,
        isGrandOpeningPromoOn(),
        isPremiumOn()
      )}
      socialSharing={socialSharing}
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
  buyingClosed: bool,
  buyingOpens: string,
};

const mapStateToProps = state => {
  const { pageAssetsData, inProgress, error } = state.hostedAssets || {};
  const featuredListingData = state.featuredListings || {};

  const getListingEntitiesById = listingIds => getListingsById(state, listingIds);

  return {
    pageAssetsData,
    featuredListingData,
    getListingEntitiesById,
    inProgress,
    error,
    buyingClosed: isBuyingClosedInState(state),
    buyingOpens: buyingOpensInState(state),
  };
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
