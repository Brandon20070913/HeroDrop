import React from 'react';
import classNames from 'classnames';

import { isLazyImagesSection, pickFieldOptions } from '../PageBuilder.helpers';
import { getPrioritySectionId } from './SectionBuilder.helpers';

// Section components
import SectionArticle from './SectionArticle';
import SectionCarousel from './SectionCarousel';
import SectionColumns from './SectionColumns';
import SectionFeatures from './SectionFeatures';
import SectionHero from './SectionHero';
import SectionListings from './SectionListings';
import SectionFooter from './SectionFooter';
// HeroDrop: looks that go by the section's ID in Console
import SectionHeroPanel from './SectionHeroPanel';
import SectionBanner from './SectionBanner';
import SectionTiles, { getTiles } from './SectionTiles';
import { SectionSteps, SectionTrust } from './SectionCards';
import SectionNews from './SectionNews';
import SectionPremium from './SectionPremium';
import SectionPolicy from './SectionPolicy';
// CapeSwap home sections (config/configHomeSections.js)
import SectionCapeSwapHero from './SectionCapeSwapHero';
import SectionFreshDrops from './SectionFreshDrops';
import SectionPickedForYou from './SectionPickedForYou';
import SectionCollectForLess from './SectionCollectForLess';
import SectionWhyCapeSwap from './SectionWhyCapeSwap';
import SectionBuildYourCollection from './SectionBuildYourCollection';
import SectionCrew from './SectionCrew';
import SectionFoundingSellers from './SectionFoundingSellers';
import SectionFreshOnShelves from './SectionFreshOnShelves';
import SectionFollowedSellers from './SectionFollowedSellers';

// Styles
// Note: these contain
// - shared classes that are passed as defaultClasses
// - dark theme overrides
// TODO: alternatively, we could consider more in-place way of theming components
import css from './SectionBuilder.module.css';

// These are shared classes.
// Use these to have consistent styles between different section components
// E.g. share the same title styles
const DEFAULT_CLASSES = {
  sectionDetails: css.sectionDetails,
  heading: css.heading,
  headingLarge: css.headingLarge,
  title: css.title,
  description: css.description,
  ctaButton: css.ctaButton,
  seeAllLink: css.seeAllLink,
  blockContainer: css.blockContainer,
  blockCard: css.blockCard,
  blockLink: css.blockLink,
  defaultLink: css.defaultLink,
};

/////////////////////////////////////////////
// Mapping of section types and components //
/////////////////////////////////////////////

const defaultSectionComponents = {
  article: { component: SectionArticle },
  carousel: { component: SectionCarousel },
  columns: { component: SectionColumns },
  features: { component: SectionFeatures },
  footer: { component: SectionFooter },
  hero: { component: SectionHero },
  listings: { component: SectionListings },
};

///////////////////////////////////////////////////
// HeroDrop: looks that go by section ID         //
///////////////////////////////////////////////////

// A section gets a special look when the owner gives it one of these IDs
// in Console ("Section ID", also called the anchor link ID). The words in it still come from Console.
// A section without one of these IDs gets the look of its section type.
//
// Two exceptions, whose places the home page adds by itself (LandingPage.js):
// - "grand-opening" is the grand opening block. The site writes its words itself
//   from config/heroDropPromo.js.
// - "news" is the news slider. Each block of that section is one slide. Without such a section
//   in Console, the slider shows the starter slides from config/configHeroDropNews.js.
// And "tiles": without such a section in Console, the home page adds the tile row's place and
// the row shows the universe tiles (config/configHeroDrop.js).
// - "premium" is the HeroDrop Premium panel. The site writes its words itself from
//   config/configHeroDropPremium.js, and draws nothing while Premium is switched off there.
export const SECTION_ID_NEWS = 'news';
export const SECTION_ID_HERO = 'hero';
export const SECTION_ID_GRAND_OPENING = 'grand-opening';
export const SECTION_ID_TILES = 'tiles';
// The section type of the tile row's place that the home page adds when Console has no "tiles"
// section. Keep it the same as in LandingPage.js.
export const SECTION_TYPE_TILES_PLACE = 'heroDropTiles';
export const SECTION_ID_HOW_IT_WORKS = 'how-it-works';
export const SECTION_ID_TRUST = 'trust';
export const SECTION_ID_PREMIUM = 'premium';
// A policy page (Fees, Shipping rules, Returns and refunds): an "Article" section with this ID
// gets the policy look. Its block with the ID "short-version" is the summary box, and the
// "On this page" list is built from the headings of its text.
export const SECTION_ID_POLICY = 'policy';
// CapeSwap home sections. The home page adds their places by itself (LandingPage.js, where the
// same IDs are listed in CAPESWAP_HOME_SECTIONS); their settings are in
// config/configHomeSections.js.
export const SECTION_ID_CAPESWAP_HERO = 'capeswap-hero';
export const SECTION_ID_FRESH_DROPS = 'fresh-drops';
export const SECTION_ID_PICKED_FOR_YOU = 'picked-for-you';
export const SECTION_ID_COLLECT_FOR_LESS = 'collect-for-less';
export const SECTION_ID_WHY_CAPESWAP = 'why-capeswap';
export const SECTION_ID_BUILD_YOUR_COLLECTION = 'build-your-collection';
export const SECTION_ID_CREW = 'capeswap-crew';
export const SECTION_ID_FOUNDING_SELLERS = 'founding-sellers';
export const SECTION_ID_FRESH_ON_SHELVES = 'fresh-on-shelves';
// CapeSwap Follow a seller (FOLLOW_SELLERS): "From sellers you follow"
export const SECTION_ID_FOLLOWED_SELLERS = 'followed-sellers';

// "isFor" is an extra check: when it says no, the section keeps the look of its section type.
const sectionComponentsById = {
  [SECTION_ID_NEWS]: { component: SectionNews },
  [SECTION_ID_HERO]: { component: SectionHeroPanel },
  [SECTION_ID_GRAND_OPENING]: { component: SectionBanner },
  [SECTION_ID_TILES]: {
    component: SectionTiles,
    // The place the home page adds by itself shows the universe tiles. A section from Console
    // needs at least one block with a title and a button address to be drawn as tiles.
    isFor: (section, fieldOptions) =>
      section.sectionType === SECTION_TYPE_TILES_PLACE ||
      getTiles(section.blocks, fieldOptions).length > 0,
  },
  [SECTION_ID_HOW_IT_WORKS]: { component: SectionSteps },
  [SECTION_ID_TRUST]: { component: SectionTrust },
  [SECTION_ID_PREMIUM]: { component: SectionPremium },
  [SECTION_ID_CAPESWAP_HERO]: { component: SectionCapeSwapHero },
  [SECTION_ID_FRESH_DROPS]: { component: SectionFreshDrops },
  [SECTION_ID_PICKED_FOR_YOU]: { component: SectionPickedForYou },
  [SECTION_ID_COLLECT_FOR_LESS]: { component: SectionCollectForLess },
  [SECTION_ID_WHY_CAPESWAP]: { component: SectionWhyCapeSwap },
  [SECTION_ID_BUILD_YOUR_COLLECTION]: { component: SectionBuildYourCollection },
  [SECTION_ID_CREW]: { component: SectionCrew },
  [SECTION_ID_FOUNDING_SELLERS]: { component: SectionFoundingSellers },
  [SECTION_ID_FRESH_ON_SHELVES]: { component: SectionFreshOnShelves },
  [SECTION_ID_FOLLOWED_SELLERS]: { component: SectionFollowedSellers },
  [SECTION_ID_POLICY]: {
    component: SectionPolicy,
    // Only an "Article" section: any other section type keeps its own look
    isFor: section => section.sectionType === 'article',
  },
};

//////////////////////
// Section builder //
//////////////////////

/**
 * @typedef {Object} FieldOption
 * @property {ReactNode} component
 * @property {Function} pickValidProps
 */

/**
 * @typedef {Object} BlockOption
 * @property {ReactNode} component
 */

/**
 * @typedef {Object} SectionOption
 * @property {ReactNode} component
 */

/**
 * @typedef {Object} SectionConfig
 * @property {string} sectionId
 * @property {string} sectionName
 * @property {('article' | 'carousel' | 'columns' | 'features' | 'hero' | 'listings')} sectionType
 */

/**
 * Build section elements from given section config array.
 *
 * @component
 * @param {Object} props
 * @param {Array<SectionConfig>} props.sections
 * @param {Object} props.options
 * @param {Object<string,FieldOption>} props.options.fieldComponents
 * @param {Object<string,BlockOption>} props.options.blockComponents
 * @param {Object<string,SectionOption>} props.options.sectionComponents
 * @param {boolean} props.options.isInsideContainer
 * @returns {JSX.Element} element containing array of sections according from given config array.
 */
const SectionBuilder = props => {
  const { sections = [], options } = props;
  const { sectionComponents = {}, isInsideContainer, ...otherOption } = options || {};

  // If there's no sections, we can't render the correct section component
  if (!sections || sections.length === 0) {
    return null;
  }

  // Selection of Section components
  const components = { ...defaultSectionComponents, ...sectionComponents };
  // The footer is never picked by ID: it is not one of the page's own sections.
  const fieldOptions = pickFieldOptions(otherOption);
  const getComponent = section => {
    const { sectionType, sectionId } = section;
    const byId = sectionType !== 'footer' ? sectionComponentsById[sectionId] : null;
    const isForSection = byId && (!byId.isFor || byId.isFor(section, fieldOptions));
    const config = isForSection ? byId : components[sectionType];
    return config?.component;
  };

  // Generate unique ids for sections if operator has managed to create duplicates
  // E.g. "foobar", "foobar1", and "foobar2"
  const sectionIds = [];
  const getUniqueSectionId = (sectionId, index) => {
    const candidate = sectionId || `section-${index + 1}`;
    if (sectionIds.includes(candidate)) {
      let sequentialCandidate = `${candidate}1`;
      for (let i = 2; sectionIds.includes(sequentialCandidate); i++) {
        sequentialCandidate = `${candidate}${i}`;
      }
      return getUniqueSectionId(sequentialCandidate, index);
    } else {
      sectionIds.push(candidate);
      return candidate;
    }
  };

  // Resolve all section ids
  const sectionsWithResolvedIds = sections.map((section, index) => ({
    ...section,
    sectionId: getUniqueSectionId(section.sectionId, index),
  }));

  // First section may prioritize its above-the-fold images
  const prioritySectionId = getPrioritySectionId(sectionsWithResolvedIds);

  return (
    <>
      {sectionsWithResolvedIds.map((section, index) => {
        const Section = getComponent(section);
        // If the default "dark" theme should be applied (when text color is white).
        // By default, this information is stored to customAppearance field
        const isDarkTheme =
          section?.appearance?.fieldType === 'customAppearance' &&
          section?.appearance?.textColor === 'white';
        const classes = classNames({ [css.darkTheme]: isDarkTheme });
        const sectionId = section.sectionId;

        if (Section) {
          const isPrioritySection = sectionId === prioritySectionId;
          return (
            <Section
              key={`${sectionId}_i${index}`}
              className={classes}
              defaultClasses={DEFAULT_CLASSES}
              isInsideContainer={isInsideContainer}
              options={{
                ...otherOption,
                defaultClasses: DEFAULT_CLASSES,
                ...(isPrioritySection ? { fetchPriority: 'high' } : {}),
                lazyImages: isLazyImagesSection(index),
              }}
              {...section}
              sectionId={sectionId}
              allSections={sectionsWithResolvedIds}
            />
          );
        } else {
          // If the section type is unknown, the app can't know what to render
          console.warn(
            `Unknown section type (${section.sectionType}) detected using sectionName (${section.sectionName}).`
          );
          return null;
        }
      })}
    </>
  );
};

export default SectionBuilder;
