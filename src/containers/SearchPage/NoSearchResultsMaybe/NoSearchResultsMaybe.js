import React from 'react';
import { Link } from 'react-router-dom';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { useConfiguration } from '../../../context/configurationContext';
import { countOfLink, useSearchCounts } from '../../../util/capeswapSearchCounts';
import configCapeSwapSearch from '../../../config/configCapeSwapSearch';
import { useNew12 } from '../../../util/capeswapNew12';
import { searchWithWords, useSpellingSuggestion } from '../../../util/capeswapSpelling';
import { NamedLink } from '../../../components';

import css from './NoSearchResultsMaybe.module.css';

const FILTER_PARAM = /^(pub_|price$|keywords$)/;

const paramsOf = search =>
  (search || '')
    .replace(/^\?/, '')
    .split('&')
    .filter(Boolean)
    .map(part => {
      const at = part.indexOf('=');
      const name = at >= 0 ? part.slice(0, at) : part;
      let value = '';
      try {
        value = at >= 0 ? decodeURIComponent(part.slice(at + 1).replace(/\+/g, ' ')) : '';
      } catch (e) {
        value = '';
      }
      return { name, value: value.trim() };
    });

/**
 * The searches to suggest when this one finds nothing (fix #3), before counting: the same words
 * without the filters (when the search had both), then the list in configCapeSwapSearch.js.
 * The search the visitor is on is never suggested.
 *
 * @param {string} search the page address's search part, like "?keywords=bat&pub_x=y"
 * @param {Object?} settings configCapeSwapSearch.js
 * @returns {Array<{key: string, href: string, textId: string, values?: Object}>}
 */
export const suggestionCandidates = (search, settings = configCapeSwapSearch) => {
  const params = paramsOf(search);
  const keywords = params.find(p => p.name === 'keywords')?.value || '';
  const hasOtherFilters = params.some(
    p => p.name !== 'keywords' && FILTER_PARAM.test(p.name) && p.value
  );
  const current = `/s${search || ''}`;
  const words =
    keywords && hasOtherFilters
      ? [
          {
            key: 'keywordsOnly',
            href: `/s?keywords=${encodeURIComponent(keywords)}`,
            textId: 'HeroDrop.noResults.suggestion.keywordsOnly',
            values: { keywords },
          },
        ]
      : [];
  const listed = (settings?.noResultsSuggestions || [])
    .filter(item => item?.id && typeof item.link === 'string' && item.link.startsWith('/s'))
    .map(item => ({
      key: item.id,
      href: item.link,
      textId: `HeroDrop.noResults.suggestion.${item.id}`,
    }));
  return [...words, ...listed].filter(item => item.href !== current);
};

/**
 * The message shown when a search finds nothing.
 * HeroDrop: the template's message on a gray tile, with "clear all filters" as a red pill.
 * CapeSwap (fix #3): then up to 3 searches to try that do find something. They show once the
 * page runs in the browser and their counts are known, so a suggestion never leads to another
 * empty page.
 * CapeSwap alerts (Build 7, ALERTS): "Tell me when one is listed" under the message, handed in
 * by the search page as alertSlot. Nothing while alerts are off.
 */
const NoSearchResultsMaybe = props => {
  const {
    listingsAreLoaded,
    totalItems,
    location,
    resetAll,
    showCreateListingsLink,
    // CapeSwap alerts (Build 7, ALERTS): "Tell me when one is listed", or nothing
    alertSlot = null,
  } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const hasNoResult = listingsAreLoaded && totalItems === 0;
  const hasSearchParams = location.search?.length > 0;
  // User friction #6: "Reset filters" keeps the search words, so after a search with words and
  // no filters it led back to the same empty page. Then the button clears the search instead.
  const params = paramsOf(location.search);
  const hasKeywords = params.some(p => p.name === 'keywords' && p.value);
  const hasFilters = params.some(
    p => p.name !== 'keywords' && FILTER_PARAM.test(p.name) && p.value
  );
  const isWordsOnly = hasKeywords && !hasFilters;

  // CapeSwap new 12 (5): "Did you mean ...?" with the misspelled words fixed. Shown only when
  // the fixed search finds something (its count is asked with the suggestions below).
  const spellingOn = useNew12('spellingHelp');
  const searchedWords = params.find(p => p.name === 'keywords')?.value || '';
  const fixedWords = useSpellingSuggestion(spellingOn && hasNoResult ? searchedWords : '');
  const didYouMeanHref = fixedWords ? searchWithWords(params, fixedWords) : null;

  const candidates = hasNoResult ? suggestionCandidates(location.search) : [];
  const { ready } = useSearchCounts(
    [...(didYouMeanHref ? [didYouMeanHref] : []), ...candidates.map(c => c.href)],
    { listingTypes: config?.listing?.listingTypes, currency: config?.currency },
    { enabled: hasNoResult }
  );
  const hasMessage = textId => typeof intl.messages?.[textId] === 'string';
  const showDidYouMean = ready && !!didYouMeanHref && countOfLink(didYouMeanHref) > 0;
  const suggestions = ready
    ? candidates
        .filter(c => countOfLink(c.href) > 0 && hasMessage(c.textId))
        .slice(0, configCapeSwapSearch.maxSuggestions || 3)
    : [];

  const createListingLinkMaybe = showCreateListingsLink ? (
    <NamedLink className={css.createListingLink} name="NewListingPage">
      <FormattedMessage id="SearchPage.createListing" />
    </NamedLink>
  ) : null;

  return hasNoResult ? (
    <div className={css.noSearchResults}>
      <p className={css.message}>
        <FormattedMessage id="SearchPage.noResults" />
      </p>
      {showDidYouMean ? (
        <p className={css.didYouMean} role="status">
          <FormattedMessage
            id="HeroDrop.new12.spelling.didYouMean"
            values={{
              link: (
                <Link className={css.didYouMeanLink} to={didYouMeanHref}>
                  {fixedWords}
                </Link>
              ),
            }}
          />
        </p>
      ) : null}
      {hasSearchParams || createListingLinkMaybe ? (
        <div className={css.actions}>
          {isWordsOnly ? (
            <Link className={css.resetAllFiltersButton} to={location.pathname || '/s'}>
              <FormattedMessage id="HeroDrop.noResults.clearSearch" />
            </Link>
          ) : hasSearchParams ? (
            <button type="button" className={css.resetAllFiltersButton} onClick={e => resetAll(e)}>
              <FormattedMessage id={'SearchPage.resetAllFilters'} />
            </button>
          ) : null}
          {createListingLinkMaybe}
        </div>
      ) : null}
      {alertSlot}
      {suggestions.length > 0 ? (
        <nav
          className={css.suggestions}
          aria-label={intl.formatMessage({ id: 'HeroDrop.noResults.suggestionsTitle' })}
        >
          <p className={css.suggestionsTitle} aria-hidden="true">
            <FormattedMessage id="HeroDrop.noResults.suggestionsTitle" />
          </p>
          <ul className={css.suggestionList}>
            {suggestions.map(s => (
              <li key={s.key}>
                <Link className={css.suggestion} to={s.href}>
                  <FormattedMessage id={s.textId} values={s.values} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  ) : null;
};

export default NoSearchResultsMaybe;
