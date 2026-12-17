import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../../util/reactIntl';
import { useFirst } from '../../../util/capeswapFirsts';
import { firstsDataOf } from '../../../util/capeswapFirstsFields';
import RetailCheck from '../../../components/CapeSwapFirsts/RetailCheck';
import {
  ActiveLine,
  HeartsLine,
  LastSoldList,
  PriceCheckSmallPrint,
  PriceHistoryList,
} from '../../../components/CapeSwapPriceCheck/PriceCheckParts';

import css from './PriceCheckDetails.module.css';

// The panel starts open only on a desktop screen with room for it: two columns and at least
// 900px tall. The same rule is in the style file, so the page doesn't jump while it loads.
const ROOMY_QUERY = '(min-width: 1072px) and (min-height: 900px)';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the rest of Price Check in the buy box, under
 * the buttons. The label and its numbers are by the price (PriceCheckSummary); here, in this
 * order:
 *
 *   - "N collectors hearted this", from 3 hearts
 *   - the panel "Price Check details":
 *       2. Last sold on CapeSwap (up to 5)
 *       3. Others for sale now (how many, the lowest price, a link to the search)
 *       4. Retail Check (the line that already exists)
 *       5. This listing's price history
 *   - the small print with the link to "How Price Check works", always in view
 *
 * A part with nothing to show is left out, and so is the panel when all four are empty. The
 * panel starts open on a tall desktop screen and closed on a phone or a short screen, until
 * someone opens or closes it.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.ready the server answered
 * @param {Object?} props.data from usePriceCheck
 * @param {Object?} props.price the listing's price (Money), for Retail Check
 * @param {Object?} props.publicData the listing's public data
 * @param {Array<Object>?} props.listingFields config.listing.listingFields
 * @returns {JSX.Element|null} nothing until the server answers, or when it has nothing to say
 */
const PriceCheckDetails = props => {
  const { ready, data, price, publicData, listingFields } = props;
  const retailOn = useFirst('retailCheck');
  // null: nobody chose yet, the screen decides
  const [open, setOpen] = useState(null);
  const [roomy, setRoomy] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const query = window.matchMedia(ROOMY_QUERY);
    const update = () => setRoomy(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  if (!ready || !data) {
    return null;
  }
  const isOpen = open === null ? roomy : open;
  const hasRetail = retailOn && !!firstsDataOf(publicData).retailPrice;
  const hasPanel =
    (data.lastSold || []).length > 0 ||
    data.active?.count > 0 ||
    hasRetail ||
    (data.history || []).length > 0;

  return (
    <div id="price-check" className={css.root} data-testid="capeswap-price-check">
      <HeartsLine hearts={data.hearts} />
      {hasPanel ? (
        <section className={css.panel} aria-labelledby="price-check-title">
          <h2 className={css.title} id="price-check-title">
            <button
              type="button"
              className={css.toggle}
              aria-expanded={isOpen}
              aria-controls="price-check-body"
              onClick={() => setOpen(!isOpen)}
            >
              <FormattedMessage id="HeroDrop.priceCheck.details" />
              <svg
                className={classNames(css.chevron, { [css.chevronOpen]: isOpen })}
                width="14"
                height="14"
                viewBox="0 0 14 14"
                aria-hidden="true"
                focusable="false"
              >
                <path d="M3 5l4 4 4-4" fill="none" strokeWidth="2" strokeLinecap="round" />
              </svg>
            </button>
          </h2>
          <div
            id="price-check-body"
            className={classNames(css.body, {
              [css.bodyOpen]: open === true,
              [css.bodyClosed]: open === false,
            })}
          >
            <LastSoldList lastSold={data.lastSold} listingFields={listingFields} />
            <ActiveLine active={data.active} />
            {hasRetail ? (
              <div className={css.part} data-testid="capeswap-price-check-retail">
                <h3 className={css.partTitle}>
                  <FormattedMessage id="HeroDrop.priceCheck.retail.title" />
                </h3>
                <RetailCheck price={price} publicData={publicData} />
              </div>
            ) : null}
            <PriceHistoryList history={data.history} />
          </div>
        </section>
      ) : null}
      <PriceCheckSmallPrint />
    </div>
  );
};

export default PriceCheckDetails;
