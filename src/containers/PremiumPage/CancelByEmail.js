import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import configHeroDrop from '../../config/configHeroDrop';

/**
 * User friction #36: the membership "renews until you cancel", but while Stripe's customer portal
 * link (manageUrl in config/configHeroDropPremium.js and configHeroDropGold.js) is empty, the
 * page had no way to cancel. Until it is set, this says who to write to.
 *
 * @param {Object} props
 * @param {string?} props.linkClassName
 * @returns {JSX.Element}
 */
const CancelByEmail = props => {
  const email = configHeroDrop.supportEmail;
  return (
    <FormattedMessage
      id="HeroDrop.premium.cancelByEmail"
      values={{
        email: (
          <a
            className={props.linkClassName}
            href={`mailto:${email}?subject=${encodeURIComponent('Change or cancel my membership')}`}
          >
            {email}
          </a>
        ),
      }}
    />
  );
};

export default CancelByEmail;
