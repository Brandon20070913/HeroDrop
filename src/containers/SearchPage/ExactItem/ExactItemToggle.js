import React, { useEffect, useState } from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { parse } from '../../../util/urlHelpers';
import { createResourceLocatorString } from '../../../util/routes';
import { postJson } from '../../../util/capeswapOneTap';
import { useAiFeatures } from '../../../util/capeswapAi';
import {
  EXACT_PARAM,
  findItemNumbers,
  hasItemNumberField,
  normalizeItemNumber,
} from '../../../util/capeswapExactItemCore';
import { PillButton } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import { getSearchPageResourceLocatorStringParams } from '../SearchPage.shared';

import css from './ExactItemToggle.module.css';

/**
 * The item number a search is about, worked out without the AI: the "exact" address
 * parameter when the toggle is on, otherwise a clear number in the search words.
 * '' when there is none, or when the marketplace has no item number field.
 */
export const exactNumberOf = (search, config) => {
  if (!hasItemNumberField(config?.listing?.listingFields)) {
    return '';
  }
  const params = typeof search === 'string' ? parse(search) : search || {};
  return (
    normalizeItemNumber(params[EXACT_PARAM]) ||
    findItemNumbers(params.keywords || '').clear[0] ||
    ''
  );
};

/**
 * CapeSwap feature 2, Exactly this item: when a search has an item or set number in it ("lego
 * 75192"), an "Only this exact item" toggle above the results. On, the search keeps to
 * listings whose item number field is that number.
 *
 * Clear numbers need no AI. An unclear one ("batman 1989": a year or a set?) is read by the AI
 * when it is on; otherwise no toggle shows and the search stays as it is.
 *
 * Needs the item number listing field (CONSOLE-TODO.md) and the switch EXACT_ITEM_ENABLED.
 *
 * @param {Object} props
 * @param {Object} props.location
 * @param {Object} props.history
 * @param {Object} props.config
 * @param {Array} props.routeConfiguration
 */
const ExactItemToggle = props => {
  const { location, history, config, routeConfiguration } = props;
  const features = useAiFeatures();
  const hasField = hasItemNumberField(config?.listing?.listingFields);
  const on = !!features.exactItem && hasField;
  const params = parse(location.search);
  // The address reader turns a search of only digits ("75192") into a number
  const keywords = params.keywords == null ? '' : `${params.keywords}`;
  const chosen = hasField ? normalizeItemNumber(params[EXACT_PARAM]) : '';
  const found = findItemNumbers(keywords);
  const clear = found.clear[0] || '';
  const needsAi = on && !chosen && !clear && found.unsure.length > 0;
  const [aiNumber, setAiNumber] = useState({ keywords: null, number: '' });

  useEffect(() => {
    if (!needsAi) {
      return undefined;
    }
    let active = true;
    postJson('/api/ai/exact-item', { query: keywords }).then(data => {
      const number = data && data.ok ? normalizeItemNumber(data.itemNumber) : '';
      if (active) {
        setAiNumber({ keywords, number });
      }
    });
    return () => {
      active = false;
    };
  }, [needsAi, keywords]);

  const number = chosen || clear || (aiNumber.keywords === keywords ? aiNumber.number : '') || '';
  if (!on || !number) {
    return null;
  }

  const goTo = nextParams => {
    const { routeName, pathParams } = getSearchPageResourceLocatorStringParams(
      routeConfiguration,
      location
    );
    history.push(
      createResourceLocatorString(routeName, routeConfiguration, pathParams, nextParams)
    );
  };
  const { [EXACT_PARAM]: omitExact, page: omitPage, ...rest } = params;
  const toggle = () => goTo(chosen ? rest : { ...rest, [EXACT_PARAM]: number });

  return (
    <div className={css.root}>
      <PillButton
        variant="quiet"
        small
        selected={!!chosen}
        aria-pressed={!!chosen}
        onClick={toggle}
        className={css.toggle}
      >
        <span className={css.box} aria-hidden="true">
          {chosen ? '✓' : ''}
        </span>
        <FormattedMessage id="HeroDrop.exactItem.toggle" values={{ number }} />
      </PillButton>
      {chosen ? (
        <p className={css.note}>
          <FormattedMessage id="HeroDrop.exactItem.on" values={{ number }} />
        </p>
      ) : null}
    </div>
  );
};

export default ExactItemToggle;
