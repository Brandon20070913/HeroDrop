import React, { useState } from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { STICKER_SHOWN, brandNamesOf, labelledImageOf } from '../../util/capeswapFirstsFields';
import { stickerBrandOf } from '../../util/capeswapProofCore';

import ListingPhotoWindow from './ListingPhotoWindow';
import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Sticker & Seal Check (5) on the listing page, for a brand that puts a sticker or seal
 * on its boxes (configFirsts.js stickerBrands):
 *
 * - "Sticker shown", a chip that opens the seller's close-up of the sticker, or
 * - "No sticker", when the seller said the item has none,
 * - and the tip for checking the sticker, in a small info box.
 *
 * It only says that the sticker is shown. It never says what the item is.
 */

// A sticker: a rounded square with a shine line (24 by 24, the line in the text color)
const StickerIcon = () => (
  <svg
    className={css.careIcon}
    viewBox="0 0 24 24"
    width="18"
    height="18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="4" y="4" width="16" height="16" rx="4" />
    <path d="M8 15l7-7M11 16l5-5" />
  </svg>
);

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing with its images
 * @param {Array<Object>} props.listingFields config.listing.listingFields, for the brand's label
 * @param {Function} props.onManageDisableScrolling
 * @returns {JSX.Element|null}
 */
const StickerCheck = props => {
  const { listing, listingFields, onManageDisableScrolling } = props;
  const intl = useIntl();
  const isOn = useFirst('stickerCheck');
  const [open, setOpen] = useState(false);
  if (!isOn || !listing) {
    return null;
  }
  const publicData = listing.attributes?.publicData || {};
  const brand = stickerBrandOf(brandNamesOf(publicData, listingFields), configFirsts.stickerBrands);
  if (!brand) {
    return null;
  }
  const photo = publicData.noSticker === true ? null : labelledImageOf(listing, STICKER_SHOWN);
  const tip = brand.tip || intl.formatMessage({ id: 'HeroDrop.firsts.sticker.defaultTip' });

  return (
    <div className={css.sticker}>
      {photo ? (
        <button type="button" className={css.stickerChip} onClick={() => setOpen(true)}>
          <StickerIcon />
          <FormattedMessage id="HeroDrop.firsts.sticker.chipShown" />
        </button>
      ) : publicData.noSticker === true ? (
        <span className={css.stickerChipPlain}>
          <StickerIcon />
          <FormattedMessage id="HeroDrop.firsts.sticker.chipNone" />
        </span>
      ) : null}
      <div className={css.stickerTip} role="note">
        <p className={css.stickerTipTitle}>
          <FormattedMessage id="HeroDrop.firsts.sticker.tipTitle" values={{ brand: brand.name }} />
        </p>
        <p className={css.stickerTipText}>{tip}</p>
      </div>
      <ListingPhotoWindow
        id="CapeSwapStickerPhoto"
        image={open ? photo : null}
        title={<FormattedMessage id="HeroDrop.firsts.sticker.windowTitle" />}
        alt={intl.formatMessage({ id: 'HeroDrop.firsts.sticker.photoAlt' })}
        onClose={() => setOpen(false)}
        onManageDisableScrolling={onManageDisableScrolling}
      />
    </div>
  );
};

export default StickerCheck;
