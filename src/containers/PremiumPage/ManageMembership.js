import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import configHeroDrop from '../../config/configHeroDrop';
import { ExternalLink } from '../../components';

import css from './ManageMembership.module.css';

/**
 * The "Manage membership" button: Stripe's own page for the member (the customer portal link,
 * manageUrl in config/configHeroDropPremium.js and configHeroDropGold.js). There a member
 * changes or cancels, sees invoices and updates their card. Under the button, the support email
 * stays as a second way.
 *
 * Shown only when the link is set. Without it the pages keep CancelByEmail, as before.
 *
 * Used on the membership page (the member box, "Good to know" and the Gold card) and on
 * Account settings > Membership.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.manageUrl the portal link; with the member's email filled in once the
 *   page knows who is signed in (getPremiumManageUrlFor, getGoldManageUrlFor)
 * @param {ReactNode?} props.note a short line between the button and the email line
 * @param {string?} props.className more style rules
 * @returns {JSX.Element|null} nothing while the link is not set
 */
const ManageMembership = props => {
  const { manageUrl, note, className } = props;
  if (!manageUrl) {
    return null;
  }
  const email = configHeroDrop.supportEmail;
  return (
    <div className={classNames(css.root, className)}>
      <ExternalLink className={css.button} href={manageUrl}>
        <FormattedMessage id="HeroDrop.premium.manageMembership" />
      </ExternalLink>
      {note ? <p className={css.note}>{note}</p> : null}
      <p className={css.byEmail}>
        <FormattedMessage
          id="HeroDrop.premium.manageByEmail"
          values={{
            email: (
              <a
                className={css.link}
                href={`mailto:${email}?subject=${encodeURIComponent(
                  'Change or cancel my membership'
                )}`}
              >
                {email}
              </a>
            ),
          }}
        />
      </p>
    </div>
  );
};

export default ManageMembership;
