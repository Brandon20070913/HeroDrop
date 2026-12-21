import React from 'react';

import {
  PriceCheckLabel,
  PriceCheckStats,
} from '../../../components/CapeSwapPriceCheck/PriceCheckParts';

import css from './PriceCheckSummary.module.css';

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): the answer by the price, the first part of Price
 * Check. With 3 or more sales of the same item in the last 12 months: the label ("Below recent
 * sales", "In line with recent sales" or "Above recent sales"), then the middle price, the
 * lowest and the highest, how many sales and between which months. With fewer: "Not enough
 * CapeSwap sales yet to compare".
 *
 * The block keeps the same room before and after the answer arrives, so "Buy now" under it
 * never moves. While the answer is on its way it says "Checking CapeSwap sales…". If the answer
 * fails to load, the whole block is left out, so no empty box is left behind (Rival Radar
 * fixes, round 1).
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.ready the server answered
 * @param {Object?} props.data from usePriceCheck
 * @param {number?} props.priceCents the price a buyer pays for the item now, in US cents
 * @returns {JSX.Element|null}
 */
const PriceCheckSummary = props => {
  const { ready, data, priceCents } = props;
  if (ready && !data) {
    return null;
  }
  return (
    <div className={css.root} data-testid="capeswap-price-check-summary">
      <PriceCheckLabel ready={ready} data={data} priceCents={priceCents} />
      {ready && data?.compare ? <PriceCheckStats compare={data.compare} compact /> : null}
    </div>
  );
};

export default PriceCheckSummary;
