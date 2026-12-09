import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { awayUntilOf, formatAwayDate } from '../../util/capeswapAway';

import { NamedLink } from '../../components';

import css from './ManageListingsPage.module.css';

/**
 * CapeSwap away mode (fix #34) on "Your listings": "You're away until Jan 5..." with a link to
 * the setting, so the seller knows why their listings are closed. Drawn after the page loads.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.currentUser
 * @returns {JSX.Element|null}
 */
const AwayListingsNote = props => {
  const { currentUser } = props;
  const intl = useIntl();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const until = mounted ? awayUntilOf(currentUser) : null;
  if (!until) {
    return null;
  }
  return (
    <p className={css.awayNote}>
      <FormattedMessage
        id="HeroDrop.away.listingsNote"
        values={{ date: formatAwayDate(intl, until) }}
      />{' '}
      <NamedLink className={css.awayLink} name="ProfileSettingsPage" to={{ hash: '#away-title' }}>
        <FormattedMessage id="HeroDrop.away.listingsLink" />
      </NamedLink>
    </p>
  );
};

export default AwayListingsNote;
