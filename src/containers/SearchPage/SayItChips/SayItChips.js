import React, { useEffect, useState } from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { parse } from '../../../util/urlHelpers';
import { createResourceLocatorString } from '../../../util/routes';
import { postJson } from '../../../util/capeswapOneTap';
import { Chips, AiLabel, StatusLine } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import { getSearchPageResourceLocatorStringParams } from '../SearchPage.shared';

import {
  SAYIT_PARAM,
  SAID_PARAM,
  completePrice,
  chipsFromParams,
  withoutChip,
} from './sayItParams';

import css from './SayItChips.module.css';

/**
 * CapeSwap feature 1, Say-it search: reads a typed sentence into filters, then shows them as
 * chips above the results. Removing a chip removes that filter.
 *
 * The page has already searched for the sentence as plain words. If the AI is off or fails,
 * that plain search simply stays.
 *
 * @param {Object} props
 * @param {Object} props.location
 * @param {Object} props.history
 * @param {Object} props.config
 * @param {Array} props.routeConfiguration
 * @param {Object} props.intl
 */
const SayItChips = props => {
  const { location, history, config, routeConfiguration, intl } = props;
  const params = parse(location.search);
  // The address reader turns "1" into the number 1, so compare it as text
  const sentence =
    `${params[SAYIT_PARAM]}` === '1' && typeof params.keywords === 'string'
      ? params.keywords
      : null;
  const [working, setWorking] = useState(false);

  const goTo = (nextParams, replace = false) => {
    const { routeName, pathParams } = getSearchPageResourceLocatorStringParams(
      routeConfiguration,
      location
    );
    const to = createResourceLocatorString(routeName, routeConfiguration, pathParams, nextParams);
    if (replace) {
      history.replace(to);
    } else {
      history.push(to);
    }
  };

  useEffect(() => {
    if (!sentence) {
      return undefined;
    }
    let active = true;
    setWorking(true);
    postJson('/api/ai/search', { sentence }).then(data => {
      if (!active) {
        return;
      }
      setWorking(false);
      const { [SAYIT_PARAM]: omitSayIt, ...rest } = params;
      const next =
        data && data.ok && data.usedAi
          ? { ...completePrice(data.params, config), [SAID_PARAM]: sentence }
          : rest; // the plain word search stays
      goTo(next, true);
    });
    return () => {
      active = false;
    };
    // Runs once for each new sentence
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sentence]);

  if (working) {
    return (
      <div className={css.root}>
        <StatusLine>
          <FormattedMessage id="HeroDrop.sayIt.working" />
        </StatusLine>
      </div>
    );
  }

  const said = params[SAID_PARAM];
  if (!said) {
    return null;
  }
  const chips = chipsFromParams(params, config, intl);
  if (chips.length === 0) {
    return null;
  }
  return (
    <div className={css.root}>
      <p className={css.readAs}>
        <AiLabel>
          <FormattedMessage id="HeroDrop.oneTap.aiLabel" />
        </AiLabel>{' '}
        <FormattedMessage id="HeroDrop.sayIt.readAs" values={{ sentence: said }} />
      </p>
      <Chips
        ariaLabel={intl.formatMessage({ id: 'HeroDrop.sayIt.chipsLabel' })}
        chips={chips.map(chip => ({
          key: chip.key,
          label: chip.label,
          removeLabel: intl.formatMessage({ id: 'HeroDrop.sayIt.remove' }, { label: chip.label }),
          onRemove: () => goTo(withoutChip(params, chip)),
        }))}
      />
    </div>
  );
};

export default SayItChips;
