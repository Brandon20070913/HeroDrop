import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { editionHoldOf } from '../../util/capeswapReview';
import { editionKeyOf, editionOf } from '../../util/capeswapProofCore';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Edition Number Guard (6) on the listing page.
 *
 * - "#123 of 1,000 · Unique on CapeSwap" while the server's last check found no other listing
 *   with the same edition (metadata.editionCheck, for the same numbers), else "#123 of 1,000".
 * - The seller of a listing held because another listing has the same edition number sees why
 *   instead: "Under review", or the team's reason after they kept it closed.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @param {boolean} props.isOwnListing
 * @returns {JSX.Element|null}
 */
const EditionLine = props => {
  const { listing, isOwnListing } = props;
  const intl = useIntl();
  const isOn = useFirst('editionGuard');
  if (!isOn || !listing) {
    return null;
  }
  const { publicData = {}, metadata = {}, privateData } = listing.attributes || {};

  const hold = isOwnListing ? editionHoldOf(metadata, privateData) : null;
  if (hold) {
    const id =
      hold.status === 'pending'
        ? 'HeroDrop.firsts.edition.sellerPending'
        : hold.reason
        ? 'HeroDrop.firsts.edition.sellerRejected'
        : 'HeroDrop.firsts.edition.sellerRejectedNoReason';
    return (
      <p className={css.inHandNotice} role="status">
        <FormattedMessage id={id} values={{ reason: hold.reason }} />
      </p>
    );
  }

  const edition = editionOf(publicData);
  if (!edition) {
    return null;
  }
  const check = metadata.editionCheck;
  const unique =
    !!check &&
    check.unique === true &&
    check.key === editionKeyOf(edition) &&
    !editionHoldOf(metadata);
  const values = {
    number: intl.formatNumber(edition.number),
    size: intl.formatNumber(edition.size),
  };
  return (
    <p className={css.edition}>
      <FormattedMessage id="HeroDrop.firsts.edition.line" values={values} />
      {unique ? (
        <>
          {' · '}
          <span className={css.editionUnique}>
            <FormattedMessage id="HeroDrop.firsts.edition.unique" />
          </span>
        </>
      ) : null}
    </p>
  );
};

export default EditionLine;
