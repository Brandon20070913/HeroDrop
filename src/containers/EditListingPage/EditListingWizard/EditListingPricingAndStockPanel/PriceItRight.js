import React from 'react';

import configBuying from '../../../../config/configCapeSwapBuying';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import {
  priceCheckLabelOf,
  usePriceCheck,
  usePriceCheckOn,
} from '../../../../util/capeswapPriceCheck';
import {
  ActiveLine,
  LastSoldList,
  PriceCheckSmallPrint,
  PriceCheckStats,
  usePriceCheckPrice,
} from '../../../../components/CapeSwapPriceCheck/PriceCheckParts';

import css from './PriceItRight.module.css';

const TITLE_ID = 'price-it-right-title';

const isCents = v => Number.isInteger(v) && v > 0;

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the "Price it right" box on the price step of
 * the sell form, right under the price. It shows what the listing page's Price Check shows:
 * completed CapeSwap sales of the same item in the last 12 months and the same item for sale
 * on CapeSwap now.
 *
 * - "Your price is below / in line with / above recent sales." follows the price as the seller
 *   types it (with 3 or more sales).
 * - A price range is suggested only when the server sends one, which it does with 5 or more
 *   sales. Nothing is worked out or estimated here: every number is the server's.
 * - With 3 or 4 sales: "A range is suggested once there are 5 sales." With fewer: "Not enough
 *   CapeSwap sales yet to compare."
 * - A listing without the answers that tell which item it is gets one line that says where to
 *   give them. In a category that has no such answers, the line is "Not enough CapeSwap sales
 *   yet to compare."
 *
 * Nothing shows while the build is off, or when the server has nothing to say. While the answer
 * is on its way the box holds its place with its title, so the form does not jump. Nothing here
 * changes the price.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.listingId the seller's own listing (a draft too)
 * @param {number?} props.priceCents the price in the form now, in US cents (empty: null or NaN)
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @returns {JSX.Element|null}
 */
const PriceItRight = props => {
  const { listingId, priceCents, listingFields } = props;
  const intl = useIntl();
  const isOn = usePriceCheckOn();
  const { ready, data } = usePriceCheck(listingId);
  const price = usePriceCheckPrice(intl);

  if (!isOn || !listingId || (ready && !data)) {
    return null;
  }

  const compare = data?.compare || null;
  // Only the server's own range, which comes with 5 or more sales
  const suggested =
    data?.suggested && isCents(data.suggested.low) && isCents(data.suggested.high)
      ? data.suggested
      : null;
  const label = priceCheckLabelOf(data, priceCents);
  const minSales = configBuying.priceCheck?.suggestMinSales || 5;

  return (
    <section
      className={css.root}
      aria-labelledby={TITLE_ID}
      aria-busy={!ready}
      data-testid="capeswap-price-it-right"
    >
      <h3 id={TITLE_ID} className={css.title}>
        <FormattedMessage id="HeroDrop.priceCheck.sell.title" />
      </h3>
      {!ready ? null : data.matched === false ? (
        <p className={css.line}>
          {/* A category with no item or set number (clothing, cosplay props, bundles) can never
              be matched, so the seller is not sent to answers that would not help */}
          <FormattedMessage
            id={
              data.canMatch === false
                ? 'HeroDrop.priceCheck.sell.notEnough'
                : 'HeroDrop.priceCheck.sell.noKey'
            }
          />
        </p>
      ) : (
        <>
          <p className={css.line}>
            <FormattedMessage id="HeroDrop.priceCheck.sell.intro" />
          </p>
          <PriceCheckStats compare={compare} />
          {compare ? (
            // Always here once there are sales to compare with, so a screen reader hears the
            // line change as the price is typed. Empty while there is no price.
            <p
              className={css.yourPrice}
              aria-live="polite"
              data-testid="capeswap-price-it-right-your-price"
            >
              {label ? (
                <FormattedMessage id={`HeroDrop.priceCheck.sell.yourPrice.${label}`} />
              ) : null}
            </p>
          ) : null}
          {suggested ? (
            <p className={css.suggested} data-testid="capeswap-price-it-right-suggested">
              <FormattedMessage
                id="HeroDrop.priceCheck.sell.suggested"
                values={{
                  low: <strong className={css.strong}>{price(suggested.low)}</strong>,
                  high: <strong className={css.strong}>{price(suggested.high)}</strong>,
                  count: suggested.count,
                }}
              />
            </p>
          ) : compare ? (
            <p className={css.line}>
              <FormattedMessage id="HeroDrop.priceCheck.sell.fewSales" values={{ min: minSales }} />
            </p>
          ) : (
            <p className={css.line}>
              <FormattedMessage id="HeroDrop.priceCheck.sell.notEnough" />
            </p>
          )}
          <LastSoldList lastSold={data.lastSold} listingFields={listingFields} headingAs="h4" />
          <ActiveLine active={data.active} headingAs="h4" />
          <PriceCheckSmallPrint />
        </>
      )}
    </section>
  );
};

export default PriceItRight;
