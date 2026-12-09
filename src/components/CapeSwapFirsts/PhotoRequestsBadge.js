import React from 'react';

import configFirsts from '../../config/configFirsts';
import { FormattedMessage } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { createSlug } from '../../util/urlHelpers';
import { photoRequestsOf } from '../../util/capeswapProofCore';

import NamedLink from '../NamedLink/NamedLink';
import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Photo Request (2) on the seller's listings page: "2 photo requests", a link to the
 * listing's photos step, where the seller can add them. Hidden when nothing is waiting.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @returns {JSX.Element|null}
 */
const PhotoRequestsBadge = props => {
  const { listing } = props;
  const isOn = useFirst('photoRequest');
  if (!isOn || !listing?.id) {
    return null;
  }
  const open = photoRequestsOf(listing.attributes?.metadata, {
    openDays: configFirsts.photoRequestOpenDays,
    angles: configFirsts.photoRequestAngles,
  }).filter(r => r.status === 'open');
  if (open.length === 0) {
    return null;
  }
  return (
    <NamedLink
      className={css.requestBadge}
      name="EditListingPage"
      params={{
        id: listing.id.uuid,
        slug: createSlug(listing.attributes?.title || ''),
        type: 'edit',
        tab: 'photos',
      }}
    >
      <FormattedMessage
        id="HeroDrop.firsts.photoRequest.sellerBadge"
        values={{ count: open.length }}
      />
    </NamedLink>
  );
};

export default PhotoRequestsBadge;
