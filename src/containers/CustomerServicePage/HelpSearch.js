import React, { useMemo, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import configHeroDrop from '../../config/configHeroDrop';

import { NamedLink } from '../../components';

import HelpIcon from './HelpIcons';
import { searchQuestions } from './CustomerServicePage.helpers';

import css from './CustomerServicePage.module.css';

/**
 * HeroDrop: section 2 of the Customer Service page. A colored band with a plain search box.
 * As the visitor types, the matching questions of "Help topics" show right under the box.
 * Nothing is sent anywhere: the search looks through the questions already on the page.
 *
 * @component
 * @param {Object} props
 * @param {Array<Object>} props.topics the topics from configHeroDropHelp.js
 * @param {Object} props.topicNames topic id => the topic's name on the page
 * @param {Function} props.onJump opens a question and goes to it: (event, id) => void
 * @returns {JSX.Element}
 */
const HelpSearch = props => {
  const { topics, topicNames, onJump } = props;
  const intl = useIntl();
  const [query, setQuery] = useState('');

  const results = useMemo(() => searchQuestions(query, topics, topicNames), [
    query,
    topics,
    topicNames,
  ]);
  const hasQuery = query.trim().length > 0;
  const email = configHeroDrop.supportEmail;

  // The round button (or Enter) goes to the best match, when there is one
  const onSubmit = e => {
    e.preventDefault();
    if (results.length > 0) {
      onJump(null, results[0].id);
    }
  };

  const status = !hasQuery
    ? ''
    : results.length > 0
    ? intl.formatMessage({ id: 'HeroDrop.customerService.search.count' }, { count: results.length })
    : intl.formatMessage({ id: 'HeroDrop.customerService.search.noResults' }, { email });

  return (
    <section className={css.band} aria-labelledby="help-search-title">
      <h2 id="help-search-title" className={css.bandTitle}>
        <FormattedMessage id="HeroDrop.customerService.search.title" />
      </h2>
      <form role="search" className={css.searchForm} onSubmit={onSubmit}>
        <label htmlFor="help-search-input" className={css.visuallyHidden}>
          <FormattedMessage id="HeroDrop.customerService.search.label" />
        </label>
        <div className={css.searchRow}>
          <input
            id="help-search-input"
            type="search"
            className={css.searchInput}
            placeholder={intl.formatMessage({
              id: 'HeroDrop.customerService.search.placeholder',
            })}
            value={query}
            onChange={e => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck="false"
            aria-describedby="help-search-status"
          />
          <button
            type="submit"
            className={css.searchButton}
            aria-label={intl.formatMessage({ id: 'HeroDrop.customerService.search.button' })}
          >
            <HelpIcon name="search" size={22} />
          </button>
        </div>
      </form>

      {/* Screen readers hear how many questions match */}
      <p id="help-search-status" className={css.visuallyHidden} role="status">
        {status}
      </p>

      {hasQuery && results.length > 0 ? (
        <ul
          className={css.results}
          aria-label={intl.formatMessage({ id: 'HeroDrop.customerService.search.resultsLabel' })}
        >
          {results.map(result => (
            <li key={result.id}>
              <NamedLink
                name="CustomerServicePage"
                to={{ hash: `#${result.id}` }}
                className={css.resultLink}
                onClick={e => onJump(e, result.id)}
              >
                <span className={css.resultQuestion}>{result.question}</span>
                <span className={css.resultTopic}>{topicNames[result.topicId]}</span>
              </NamedLink>
            </li>
          ))}
        </ul>
      ) : null}

      {hasQuery && results.length === 0 ? (
        <p className={css.noResults} data-testid="help-no-results">
          <FormattedMessage
            id="HeroDrop.customerService.search.noResults"
            values={{
              email: (
                <a className={css.noResultsLink} href={`mailto:${email}`}>
                  {email}
                </a>
              ),
            }}
          />
        </p>
      ) : null}
    </section>
  );
};

export default HelpSearch;
