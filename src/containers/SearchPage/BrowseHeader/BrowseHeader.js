import React from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { constructQueryParamName } from '../../../util/search';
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

/**
 * HeroDrop: the top of the browse page.
 * A breadcrumb line ("Home / Shop all"), the page title ("Shop all", or the name of the picked
 * category) with the number of results under it, and the sort options at the right.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {Array<Object>?} props.categoryPath the picked category, from getCategoryPath()
 * @param {string?} props.keywords the words searched for, if any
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
  const parents = hasWords ? categoryPath : categoryPath.slice(0, -1);
  const resultsTitle = hasWords
    ? intl.formatMessage(
        { id: hasCategory ? 'HeroDrop.browse.resultsForIn' : 'HeroDrop.browse.resultsFor' },
        { keywords: searchWords, category: categoryName }
      )
    : null;
  const crumbTitle = hasWords
    ? intl.formatMessage({ id: 'HeroDrop.browse.resultsFor' }, { keywords: searchWords })
    : categoryName || shopAll;
  const title = resultsTitle || categoryName || shopAll;
  const showShopAllLink = hasCategory || hasWords;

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
