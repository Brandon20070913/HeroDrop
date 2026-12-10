import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { createSlug } from '../../util/urlHelpers';
import { isPublicQuestionsOn, unansweredCountOf } from '../../util/capeswapQuestionsCore';

import NamedLink from '../NamedLink/NamedLink';
import css from './QuestionsWaitingBadge.module.css';

/**
 * CapeSwap trust rebuild (1-6) on the seller's listings page: "2 questions to answer", a link
 * to the questions on the listing page. Hidden when nothing is waiting.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the seller's own listing
 * @returns {JSX.Element|null}
 */
const QuestionsWaitingBadge = props => {
  const { listing } = props;
  if (!isPublicQuestionsOn() || !listing?.id) {
    return null;
  }
  const count = unansweredCountOf(listing.attributes?.metadata);
  if (count === 0) {
    return null;
  }
  return (
    <NamedLink
      className={css.waitingBadge}
      name="ListingPage"
      params={{ id: listing.id.uuid, slug: createSlug(listing.attributes?.title || '') }}
      to={{ hash: '#questions' }}
    >
      <FormattedMessage id="HeroDrop.questions.sellerBadge" values={{ count }} />
    </NamedLink>
  );
};

export default QuestionsWaitingBadge;
