import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { constructQueryParamName, parseSelectFilterOptions } from '../../../util/search';
import { stringify } from '../../../util/urlHelpers';

import { NamedLink } from '../../../components';

import css from './BrowseHeader.module.css';

/**
 * The category the visitor has picked, as a path from the top level down:
 * e.g. [{ id: 'comics', name: 'Comics', params: { pub_categoryLevel1: 'comics' } }].
 * It is read from the page address and the categories the owner made in Console.
 *
 * @param {Object?} categoryConfiguration config.categoryConfiguration
 * @param {Object?} queryParams the search parameters in the page address
 * @returns {Array<{ id: string, name: string, params: Object }>} empty when no category is picked
 */
export const getCategoryPath = (categoryConfiguration, queryParams) => {
  const { key = 'categoryLevel', scope = 'public', categories = [] } = categoryConfiguration || {};
  const path = [];
  let options = categories;
  let params = {};

  for (let level = 1; Array.isArray(options) && options.length > 0; level++) {
    const paramName = constructQueryParamName(`${key}${level}`, scope);
    const selected = queryParams?.[paramName];
    const found = selected ? options.find(category => category.id === selected) : null;
    if (!found) {
      break;
    }
    params = { ...params, [paramName]: found.id };
    path.push({ id: found.id, name: found.name, params });
    options = found.subcategories;
  }
  return path;
};

// "Lowest price first", as the sort is written in the page address
const DEALS_SORT = '-price';

/**
 * Pre-launch fix 4: is this the "Deals" page? The "Deals" menu item opens Shop all with the
 * lowest price first (/s?sort=-price), and that page is called "Deals".
 *
 * It is "Deals" wherever the page would otherwise be called "Shop all": with searched words
 * the page is named after the words, and with a picked category after the category, as before.
 * The list of sold items is never "Deals": nothing there is for sale.
 *
 * @param {Object?} queryParams the search parameters in the page address
 * @param {Object?} options
 * @param {boolean?} options.hasCategory a category is picked
 * @param {boolean?} options.soldView the "Sold" switch is on
 * @returns {boolean}
 */
export const isDealsSearch = (queryParams, { hasCategory = false, soldView = false } = {}) => {
  const { sort, keywords, address } = queryParams || {};
  const hasWords = [keywords, address].some(w => typeof w === 'string' && w.trim().length > 0);
  return sort === DEALS_SORT && !hasWords && !hasCategory && !soldView;
};

// Four Comics menu links open comics with one comic feature picked, like "Key issues":
// /s?pub_categoryLevel1=comics&pub_comicFeatures=has_any:key-issue
// Each of those pages takes the name of the menu link that opens it, in every language.
const COMIC_FEATURES_PARAM = 'pub_comicFeatures';
const COMIC_FEATURE_PAGE_NAME_IDS = {
  'key-issue': 'HeroDrop.megaMenu.comics.top.keyIssues',
  'variant-cover': 'HeroDrop.megaMenu.comics.top.variants',
  'first-appearance': 'HeroDrop.megaMenu.comics.hot.firstAppearances',
  signed: 'HeroDrop.megaMenu.comics.hot.signedComics',
};

/**
 * The name of a Comics menu page that opens with one comic feature picked: "Key issues",
 * "Variant covers", "First appearances" or "Signed comics". Their heading said "Comics", the
 * name of the category.
 *
 * Only that feature is picked among the comic features. The universe ("Marvel key issues") and
 * other filters keep the name. With searched words the page is named after the words, as
 * before, and with another feature picked as well it is the category's page again.
 *
 * @param {Object?} queryParams the search parameters in the page address
 * @returns {string|null} the id of the page's name in the translations, or null
 */
export const comicFeaturePageNameId = queryParams => {
  const { keywords, address } = queryParams || {};
  const hasWords = [keywords, address].some(w => typeof w === 'string' && w.trim().length > 0);
  const features = queryParams?.[COMIC_FEATURES_PARAM];
  if (hasWords || typeof features !== 'string') {
    return null;
  }
  const picked = parseSelectFilterOptions(features)
    .map(feature => feature.trim())
    .filter(Boolean);
  const feature = picked.length === 1 ? picked[0] : null;
  return feature && Object.prototype.hasOwnProperty.call(COMIC_FEATURE_PAGE_NAME_IDS, feature)
    ? COMIC_FEATURE_PAGE_NAME_IDS[feature]
    : null;
};

/**
 * HeroDrop: the top of the browse page.
 * A breadcrumb line ("Home / Shop all"), the page title ("Shop all", or the name of the picked
 * category) with the number of results under it, and the sort options at the right.
 * Pre-launch fix 4: on the "Deals" page (Shop all, lowest price first) the title is "Deals"
 * and the line reads "Home / Shop all / Deals".
 * The Comics menu pages with one comic feature picked are named after their menu link, one step
 * below the category: "Home / Shop all / Comics / Key issues".
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {Array<Object>?} props.categoryPath the picked category, from getCategoryPath()
 * @param {string?} props.keywords the words searched for, if any
 * @param {boolean?} props.deals this is the "Deals" page: see isDealsSearch()
 * @param {string?} props.featurePageNameId the name of a Comics menu page such as "Key issues":
 *   see comicFeaturePageNameId()
 * @param {boolean?} props.soldView the "Sold" switch is on: the page is "Sold items".
 * @param {number?} props.resultsCount how many listings the search found
 * @param {boolean?} props.listingsAreLoaded
 * @param {boolean?} props.searchInProgress
 * @param {ReactNode?} props.sortByComponent the sort options (shown from tablet width up)
 * @returns {JSX.Element} the header of the browse page
 */
const BrowseHeader = props => {
  const intl = useIntl();
  const {
    rootClassName,
    className,
    categoryPath = [],
    keywords,
    deals = false,
    featurePageNameId = null,
    soldView = false,
    resultsCount,
    listingsAreLoaded,
    searchInProgress = false,
    sortByComponent,
  } = props;

  const classes = classNames(rootClassName || css.root, className);
  const shopAll = intl.formatMessage({ id: 'HeroDrop.browse.shopAll' });

  const hasCategory = categoryPath.length > 0;
  const categoryName = hasCategory ? categoryPath[categoryPath.length - 1].name : null;
  // User friction X7: after a word search the page is named after the words, not "Shop all".
  // The picked category, if any, stays in the title and becomes the last link of the path.
  const searchWords = typeof keywords === 'string' ? keywords.trim() : '';
  const hasWords = searchWords.length > 0;
  // "Key issues" and the other Comics menu pages are named like a step below the category,
  // so the category becomes a link
  const featureName =
    featurePageNameId && !hasWords ? intl.formatMessage({ id: featurePageNameId }) : null;
  const parents = hasWords || featureName ? categoryPath : categoryPath.slice(0, -1);
  const resultsTitle = hasWords
    ? intl.formatMessage(
        { id: hasCategory ? 'HeroDrop.browse.resultsForIn' : 'HeroDrop.browse.resultsFor' },
        { keywords: searchWords, category: categoryName }
      )
    : null;
  // Pre-launch fix 4: "Deals" takes the place of "Shop all", never of words or a category
  const isDeals = deals && !hasWords && !hasCategory;
  // Fix round 2, fix 5: with the "Sold" switch on, the page is "Sold items" (its tab title too)
  const pageName = soldView
    ? intl.formatMessage({ id: 'HeroDrop.browse.soldItems' })
    : isDeals
    ? intl.formatMessage({ id: 'HeroDrop.browse.deals' })
    : shopAll;
  const crumbTitle = hasWords
    ? intl.formatMessage({ id: 'HeroDrop.browse.resultsFor' }, { keywords: searchWords })
    : featureName || categoryName || pageName;
  const title = resultsTitle || featureName || categoryName || pageName;
  const showShopAllLink = hasCategory || hasWords || isDeals || !!featureName;

  return (
    <header className={classes}>
      <nav
        className={css.breadcrumb}
        aria-label={intl.formatMessage({ id: 'HeroDrop.browse.breadcrumbLabel' })}
      >
        <ol className={css.crumbs}>
          <li className={css.crumb}>
            <NamedLink name="LandingPage" className={css.crumbLink}>
              <FormattedMessage id="HeroDrop.browse.home" />
            </NamedLink>
          </li>
          {showShopAllLink ? (
            <li className={css.crumb}>
              <NamedLink name="SearchPage" className={css.crumbLink}>
                {shopAll}
              </NamedLink>
            </li>
          ) : null}
          {parents.map(category => (
            <li key={category.id} className={css.crumb}>
              <NamedLink
                name="SearchPage"
                to={{ search: `?${stringify(category.params)}` }}
                className={css.crumbLink}
              >
                {category.name}
              </NamedLink>
            </li>
          ))}
          <li className={classNames(css.crumb, css.crumbCurrent)} aria-current="page">
            {crumbTitle}
          </li>
        </ol>
      </nav>

      <div className={css.titleRow}>
        <div className={css.titles}>
          <h1 className={css.title}>{title}</h1>
          <p className={css.count} aria-live="polite">
            {searchInProgress ? (
              <FormattedMessage id="MainPanelHeader.loadingResults" />
            ) : listingsAreLoaded ? (
              <FormattedMessage
                id="MainPanelHeader.foundResults"
                values={{ count: resultsCount }}
              />
            ) : null}
          </p>
        </div>
        {sortByComponent ? <div className={css.sort}>{sortByComponent}</div> : null}
      </div>
    </header>
  );
};

export default BrowseHeader;
