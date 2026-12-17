import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { saleConditionLabel } from '../../../util/capeswapRecentSales';
import { useFirstsPrice } from '../../../components/CapeSwapFirsts/firstsPrice';
import { AspectRatioWrapper } from '../../../components';

import css from './SoldResults.module.css';

const { Money } = sdkTypes;

// The day as the server sent it (a calendar day), never moved by the visitor's time zone
const dayText = (intl, day) =>
  intl.formatDate(`${day}T12:00:00Z`, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });

/**
 * CapeSwap Price Check (Build 5, PRICE_CHECK): one sold item among the "Sold" results. It looks
 * like a listing card, but it is not for sale, so it is not a link and has no heart, no seller
 * and no buy button: a photo with a "Sold" tag, the title, the condition, "Sold for $55" and
 * "Sold Dec 3, 2026".
 *
 * The photo's box keeps its shape, so nothing moves when the photo arrives. Without a photo, or
 * when it doesn't load, the box says "No photo".
 *
 * @component
 * @param {Object} props
 * @param {Object} props.item { title, facts, amount (US cents), soldOn ('YYYY-MM-DD'), photoUrl }
 * @param {Array<Object>?} props.listingFields config.listing.listingFields (the grade's name)
 * @param {number?} props.aspectWidth the photo box's shape, as on a listing card
 * @param {number?} props.aspectHeight
 * @returns {JSX.Element}
 */
const SoldCard = props => {
  const { item, listingFields, aspectWidth = 1, aspectHeight = 1 } = props;
  const { title, facts, amount, soldOn, photoUrl } = item || {};
  const intl = useIntl();
  const priceText = useFirstsPrice(intl);
  // The photo that didn't load. Kept by its address, so another item's photo gets its own try.
  const [brokenUrl, setBrokenUrl] = useState(null);
  const hasPhoto = !!photoUrl && brokenUrl !== photoUrl;
  const condition = saleConditionLabel(facts || {}, intl, listingFields);

  return (
    <div className={css.card}>
      <div className={css.photo}>
        <AspectRatioWrapper className={css.photoBox} width={aspectWidth} height={aspectHeight}>
          {hasPhoto ? (
            <img
              className={css.image}
              src={photoUrl}
              alt={title || ''}
              loading="lazy"
              decoding="async"
              onError={() => setBrokenUrl(photoUrl)}
            />
          ) : (
            <span className={css.noPhoto}>
              <FormattedMessage id="HeroDrop.priceCheck.sold.noPhoto" />
            </span>
          )}
        </AspectRatioWrapper>
        <span className={css.tag}>
          <FormattedMessage id="HeroDrop.priceCheck.sold.tag" />
        </span>
      </div>
      <div className={css.info}>
        <h3 className={css.title}>{title}</h3>
        {condition ? <p className={css.meta}>{condition}</p> : null}
        <p className={css.price}>
          <FormattedMessage
            id="HeroDrop.priceCheck.sold.cardPrice"
            values={{ price: priceText(new Money(amount, 'USD')) }}
          />
        </p>
        {soldOn ? (
          <p className={css.date}>
            <FormattedMessage
              id="HeroDrop.priceCheck.sold.cardDate"
              values={{ date: dayText(intl, soldOn) }}
            />
          </p>
        ) : null}
      </div>
    </div>
  );
};

export default SoldCard;
