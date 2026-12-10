import React, { useEffect, useState } from 'react';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import configFeatures22 from '../../../config/configFeatures22';
import { useFirst } from '../../../util/capeswapFirsts';
import { useFeature22 } from '../../../util/capeswapFeatures22';
import { factTagsOf, keyIssueNoteOf } from '../../../util/capeswapFactTagsCore';
import { MAX_TRUST_CHIPS, trustChipsOf } from '../../../util/capeswapTrustChips';

import css from './TrustChips.module.css';

/**
 * CapeSwap (fix #18 of the "50 fixes" job): at most 3 short trust chips next to the price, in
 * the owner's order (see util/capeswapTrustChips.js). They are plain words, not buttons: the
 * "Trust details" panel right under them has the full parts.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing, with its author, images and current stock
 * @param {Object?} props.author the seller
 * @param {Array<Object>?} props.listingFields Console listing fields
 * @returns {JSX.Element|null} the chips, or nothing when none apply
 */
/**
 * The chips next to the price: the trust chips first, in the owner's order, then the collector
 * fact tags (22 features, 21) in the room that is left. Never more than 3 in all. The fact
 * tags that don't fit are listed in "Trust details".
 *
 * @returns {{ chips: Array<Object>, factTags: Array<string>, extraFactTags: Array<string>,
 *   keyIssueNote: string }}
 */
const useChips = ({ listing, author, listingFields }) => {
  const factTagsOn = useFeature22('factTags');
  const switches = {
    inHand: useFirst('inHand'),
    boxMap: useFirst('boxMap'),
    stickerCheck: useFirst('stickerCheck'),
    editionGuard: useFirst('editionGuard'),
    receiptOnFile: useFirst('receiptOnFile'),
    packingScore: useFirst('packingScore'),
    retailCheck: useFirst('retailCheck'),
  };
  const chips = trustChipsOf({ listing, author, listingFields, isOn: name => !!switches[name] });
  const publicData = listing?.attributes?.publicData;
  const allFactTags = factTagsOn ? factTagsOf(publicData, configFeatures22.factTags) : [];
  const room = Math.max(0, MAX_TRUST_CHIPS - chips.length);
  return {
    chips,
    factTags: allFactTags.slice(0, room),
    extraFactTags: allFactTags.slice(room),
    keyIssueNote: factTagsOn
      ? keyIssueNoteOf(publicData, configFeatures22.factTags, configFeatures22.keyIssueNoteMax)
      : '',
  };
};

export const TrustChips = props => {
  const intl = useIntl();
  const { chips, factTags } = useChips(props);
  if (chips.length === 0 && factTags.length === 0) {
    return null;
  }
  return (
    <ul className={css.chips} aria-label={intl.formatMessage({ id: 'HeroDrop.trust.chipsLabel' })}>
      {chips.map(chip => (
        <li key={chip.id} className={css.chip}>
          {chip.id === 'boxFlaws' ? (
            <FormattedMessage
              id={
                chip.count > 0 ? 'HeroDrop.trust.chip.boxFlaws' : 'HeroDrop.trust.chip.boxNoFlaws'
              }
              values={{ count: chip.count }}
            />
          ) : (
            <FormattedMessage id={`HeroDrop.trust.chip.${chip.id}`} />
          )}
        </li>
      ))}
      {factTags.map(tag => (
        <li key={`fact-${tag}`} className={classNames(css.chip, css.factChip)}>
          <FormattedMessage id={`HeroDrop.factTags.tag.${tag}`} />
        </li>
      ))}
    </ul>
  );
};

/**
 * CapeSwap Collector fact tags (22 features, 21) inside "Trust details": the tags that had no
 * room next to the price, and the key issue note ("Key issue: 1st appearance of Venom").
 * Nothing when the listing has neither.
 *
 * @component
 * @param {Object} props the same as TrustChips
 * @returns {JSX.Element|null}
 */
export const FactTagsDetails = props => {
  const { extraFactTags, keyIssueNote } = useChips(props);
  if (extraFactTags.length === 0 && !keyIssueNote) {
    return null;
  }
  return (
    <div className={css.facts}>
      {keyIssueNote ? (
        <p className={css.factsLine}>
          <FormattedMessage
            id="HeroDrop.factTags.details.keyIssue"
            values={{ note: keyIssueNote }}
          />
        </p>
      ) : null}
      {extraFactTags.length > 0 ? (
        <div className={css.factsLine}>
          <span className={css.factsLabel}>
            <FormattedMessage id="HeroDrop.factTags.details.label" />
          </span>
          <ul className={css.factsList}>
            {extraFactTags.map(tag => (
              <li key={tag} className={classNames(css.chip, css.factChip)}>
                <FormattedMessage id={`HeroDrop.factTags.tag.${tag}`} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
};

// The panel is open by default from this width up (the item page's two columns)
const WIDE_QUERY = '(min-width: 1024px)';

/**
 * CapeSwap (fix #18): "Trust details", one panel for every trust part of the listing. Open by
 * default on a desktop, closed on a phone. Until someone opens or closes it, the screen width
 * decides (in the style file, so the page doesn't jump while it loads). A panel with nothing in
 * it is not shown. On the seller's own listing it starts open, because the seller's notices
 * (an In hand pause, an edition check) are in it.
 *
 * @component
 * @param {Object} props
 * @param {Node} props.children the trust parts
 * @param {boolean?} props.openForSeller start open (the seller's own listing)
 * @returns {JSX.Element} the panel
 */
export const TrustDetails = props => {
  const { children, openForSeller = false } = props;
  // null: nobody chose yet, the screen width decides
  const [open, setOpen] = useState(openForSeller ? true : null);
  const [wide, setWide] = useState(false);
  // The seller's own listing is only known once the page has loaded: open it then
  useEffect(() => {
    if (openForSeller) {
      setOpen(true);
    }
  }, [openForSeller]);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) {
      return undefined;
    }
    const query = window.matchMedia(WIDE_QUERY);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);
  const isOpen = open === null ? wide : open;

  return (
    <section className={css.details} aria-labelledby="trust-details-title">
      <h2 className={css.detailsTitle} id="trust-details-title">
        <button
          type="button"
          className={css.toggle}
          aria-expanded={isOpen}
          aria-controls="trust-details-body"
          onClick={() => setOpen(!isOpen)}
        >
          <FormattedMessage id="HeroDrop.trust.details" />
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
        id="trust-details-body"
        className={classNames(css.body, {
          [css.bodyOpen]: open === true,
          [css.bodyClosed]: open === false,
        })}
      >
        {children}
      </div>
    </section>
  );
};

export default TrustChips;
