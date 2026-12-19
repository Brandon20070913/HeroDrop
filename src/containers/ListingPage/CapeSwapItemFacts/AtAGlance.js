import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { formatMoneyShort } from '../../../util/currency';
import { postJson } from '../../../util/capeswapOneTap';
import { useAiFeatures } from '../../../util/capeswapAi';
import { shippingSettings } from '../../../util/capeswapShipping';
import { glanceFacts, glanceLineIds, wordingFacts } from '../../../util/capeswapAtAGlanceCore';
import { useFeature22 } from '../../../util/capeswapFeatures22';
import { SHIPS_TO_US_ONLY, isUsOnly, shipsToOf } from '../../../util/capeswapShipsToCore';
import { useNew12 } from '../../../util/capeswapNew12';
import { shipsFromNames, shipsFromOf } from '../../../util/capeswapShipsFrom';
import { useConfiguration } from '../../../context/configurationContext';
import { ItemGuaranteeText } from '../ItemParts';

import css from './AtAGlance.module.css';

const { Money } = sdkTypes;
const PRICE_TOKEN = '{price}';

// Fix #22 of the "50 fixes" job: "If it's not as described, the seller pays return shipping."
// A CapeSwap rule for every order, so it is on every listing, just before the guarantee line,
// and the AI never rewords it (the server's list of lines doesn't have it).
const RETURN_SHIPPING = 'returnShipping';
const lineIdsOf = facts => {
  const ids = glanceLineIds(facts);
  const guarantee = ids.indexOf('guarantee');
  return [...ids.slice(0, guarantee), RETURN_SHIPPING, ...ids.slice(guarantee)];
};

/**
 * The facts of one listing, ready for the box.
 */
export const factsOf = listing => {
  const { publicData = {}, price = null } = listing?.attributes || {};
  return glanceFacts({
    publicData,
    price,
    authorPublicData: listing?.author?.attributes?.profile?.publicData,
    signatureOverCents: shippingSettings.signatureAndInsuranceOverUSD * 100,
  });
};

const shipPriceText = (intl, ship) =>
  ship && ship.priceCents > 0
    ? formatMoneyShort(intl, new Money(ship.priceCents, ship.currency))
    : null;

/**
 * A line in plain words, from the facts. These never need the AI.
 */
const PlainLine = ({ id, facts, shipPrice, limit }) => {
  const { ship } = facts;
  if (id === 'ship') {
    const kind = ship.priceCents === 0 ? 'free' : ship.priceCents > 0 ? 'paid' : 'unknown';
    return (
      <FormattedMessage
        id={`HeroDrop.atAGlance.ship.${kind}`}
        values={{ days: ship.days, price: shipPrice }}
      />
    );
  }
  if (id === 'pickup') {
    return <FormattedMessage id="HeroDrop.atAGlance.pickup" />;
  }
  if (id === 'signature') {
    return <FormattedMessage id="HeroDrop.atAGlance.signature" values={{ limit }} />;
  }
  if (id === RETURN_SHIPPING) {
    return <FormattedMessage id="HeroDrop.atAGlance.returnShipping" />;
  }
  if (id === 'international' || id === 'returns') {
    const answer = facts[id] ? 'yes' : 'no';
    return <FormattedMessage id={`HeroDrop.atAGlance.${id}.${answer}`} />;
  }
  return null;
};

/**
 * CapeSwap Shipping and returns at a glance (AI feature 14), in the listing page's buy column:
 * how fast it ships and for how much, signature and insurance over $500, whether it ships
 * outside the United States, whether the seller takes change-of-mind returns, who pays return
 * shipping when an item is not as described, and the CapeSwap Guarantee.
 *
 * Every line comes from the listing's settings, the seller's shop answers and the shipping
 * rules, in plain words. When the AI is on, smoother wording for the same facts replaces the
 * plain lines once it arrives (the server checked each one against the facts). The guarantee
 * line is never reworded.
 *
 * Fix #15 of the "50 fixes" job: the box is "Good to know" and shows on every listing. While the
 * switch (AI_AT_A_GLANCE_ENABLED) is off, it keeps the plain lines.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its author
 * @returns {JSX.Element} the box, or the guarantee tile
 */
const AtAGlance = ({ listing }) => {
  const intl = useIntl();
  const features = useAiFeatures();
  const on = !!features.atAGlance;
  // CapeSwap Ships to my country (22 features, 12): the listing's "Ships to" choice gives the
  // line about other countries, in plain words that the AI never rewords
  const shipsToOn = useFeature22('shipsTo');
  const config = useConfiguration();
  // CapeSwap new 12 (4): "Ships from Texas, United States." after the shipping line
  const shipsFromOn = useNew12('shipsFrom');
  const shipsFrom = shipsFromOn
    ? shipsFromNames(shipsFromOf(listing?.attributes?.publicData), config?.localization?.locale)
    : null;
  const plainFacts = factsOf(listing);
  const shipsTo = shipsToOn && plainFacts.ship ? shipsToOf(listing?.attributes?.publicData) : null;
  // While CapeSwap ships within the United States only, the older Console answer "Ships
  // internationally" never says otherwise, also with "Ships to my country" switched off
  const usOnlyFacts =
    plainFacts.ship && isUsOnly() ? { ...plainFacts, international: false } : plainFacts;
  const facts = shipsTo
    ? { ...plainFacts, international: shipsTo !== SHIPS_TO_US_ONLY }
    : usOnlyFacts;
  const sentKey = JSON.stringify(wordingFacts(facts));
  const [wording, setWording] = useState(null);

  useEffect(() => {
    let active = true;
    if (on) {
      postJson('/api/ai/at-a-glance', { facts: JSON.parse(sentKey) }).then(data => {
        if (active && data && data.ok && data.lines && typeof data.lines === 'object') {
          setWording({ key: sentKey, lines: data.lines });
        }
      });
    }
    return () => {
      active = false;
    };
  }, [on, sentKey]);

  const shipPrice = shipPriceText(intl, facts.ship);
  const limit = formatMoneyShort(
    intl,
    new Money(shippingSettings.signatureAndInsuranceOverUSD * 100, 'USD')
  );
  const aiLines = on && wording && wording.key === sentKey ? wording.lines : {};
  const aiLine = id => {
    const line = typeof aiLines[id] === 'string' ? aiLines[id] : null;
    if (!line) {
      return null;
    }
    if (line.includes(PRICE_TOKEN)) {
      return shipPrice ? line.split(PRICE_TOKEN).join(shipPrice) : null;
    }
    return line;
  };

  return (
    <section className={css.root} aria-labelledby="capeswapAtAGlanceTitle">
      <h2 id="capeswapAtAGlanceTitle" className={css.title}>
        <FormattedMessage id="HeroDrop.atAGlance.title" />
      </h2>
      <ul className={css.lines}>
        {lineIdsOf(facts).map(id => (
          <React.Fragment key={id}>
            <li className={id === 'guarantee' ? css.guaranteeLine : css.line} data-line={id}>
              {id === 'guarantee' ? (
                <ItemGuaranteeText />
              ) : id === 'international' && shipsTo ? (
                <FormattedMessage id={`HeroDrop.shipsTo.glance.${shipsTo}`} />
              ) : (
                aiLine(id) || (
                  <PlainLine id={id} facts={facts} shipPrice={shipPrice} limit={limit} />
                )
              )}
            </li>
            {id === 'ship' && shipsFrom ? (
              <li className={css.line} data-line="shipsFrom">
                <FormattedMessage
                  id="HeroDrop.new12.shipsFrom.glance"
                  values={{ place: shipsFrom.long }}
                />
              </li>
            ) : null}
          </React.Fragment>
        ))}
      </ul>
    </section>
  );
};

export default AtAGlance;
