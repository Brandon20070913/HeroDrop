import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useNew12 } from '../../util/capeswapNew12';
import configHeroDrop from '../../config/configHeroDrop';
import { ExternalLink } from '../../components';

import css from './MembershipBilling.module.css';

const money = (intl, amount, currency) =>
  Number.isInteger(amount) && currency
    ? intl.formatNumber(amount / 100, { style: 'currency', currency })
    : null;

const day = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : null;

const SupportEmail = () => {
  const email = configHeroDrop.supportEmail;
  return (
    <a className={css.link} href={`mailto:${email}`}>
      {email}
    </a>
  );
};

const Membership = ({ intl, membership }) => {
  const price = money(intl, membership.amount, membership.currency);
  return (
    <li className={css.membership}>
      <p className={css.membershipName}>
        {membership.name || <FormattedMessage id="HeroDrop.new12.billing.membership" />}
        {price && membership.interval ? (
          <span className={css.price}>
            {' · '}
            <FormattedMessage
              id="HeroDrop.new12.billing.price"
              values={{ price, interval: membership.interval }}
            />
          </span>
        ) : null}
      </p>
      <p className={css.line}>
        {membership.status === 'pastDue' ? (
          <FormattedMessage id="HeroDrop.new12.billing.pastDue" />
        ) : membership.status === 'ends' && membership.endsOn ? (
          <FormattedMessage
            id="HeroDrop.new12.billing.endsOn"
            values={{ date: <strong>{day(intl, membership.endsOn)}</strong> }}
          />
        ) : membership.renewsOn ? (
          <FormattedMessage
            id="HeroDrop.new12.billing.renewsOn"
            values={{
              date: <strong>{day(intl, membership.renewsOn)}</strong>,
              price: price || '',
              hasPrice: price ? 'yes' : 'no',
            }}
          />
        ) : null}
      </p>
    </li>
  );
};

/**
 * CapeSwap new 12, feature 8: "Your billing" on the Premium page (user friction 36).
 *
 * For a signed-in member: when their Premium or Gold membership renews (or ends), and what
 * they were charged, newest first, each with Stripe's own receipt page. Read from Stripe by the
 * server; nothing here can charge or change anything. How to cancel stays where it was on the
 * page (the manage link, or the email line).
 *
 * Drawn only in the browser after the page wakes up (the server draws everyone signed out), and
 * only while the feature is on.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isSignedIn
 * @param {boolean} props.isMember Premium or Gold, per the account: says so when Stripe has
 *   nothing for them
 * @returns {JSX.Element|null}
 */
const MembershipBilling = props => {
  const { isSignedIn, isMember } = props;
  const intl = useIntl();
  const isOn = useNew12('membershipBilling');
  const [answer, setAnswer] = useState(null);
  const wanted = isOn && isSignedIn;

  useEffect(() => {
    if (!wanted) {
      return undefined;
    }
    let live = true;
    firstsFetch('/api/capeswap/membership-billing').then(got => {
      if (live) {
        setAnswer(got?.ok ? got : { failed: true });
      }
    });
    return () => {
      live = false;
    };
  }, [wanted]);

  if (!wanted || !answer) {
    return null;
  }

  const memberships = answer.memberships || [];
  const charges = answer.charges || [];
  const hasAny = memberships.length > 0 || charges.length > 0;

  // Nothing to show to someone who never paid
  if (!hasAny && !isMember) {
    return null;
  }

  return (
    <section className={css.root} aria-labelledby="capeswap-billing-title">
      <h2 id="capeswap-billing-title" className={css.title}>
        <FormattedMessage id="HeroDrop.new12.billing.title" />
      </h2>

      {answer.failed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.new12.billing.failed" />
        </p>
      ) : !hasAny ? (
        <p className={css.line}>
          <FormattedMessage
            id={
              answer.needsEmailCheck
                ? 'HeroDrop.new12.billing.confirmEmail'
                : 'HeroDrop.new12.billing.notFound'
            }
            values={{ email: <SupportEmail /> }}
          />
        </p>
      ) : (
        <>
          {memberships.length > 0 ? (
            <ul className={css.memberships}>
              {memberships.map((membership, i) => (
                <Membership key={`m-${i}`} intl={intl} membership={membership} />
              ))}
            </ul>
          ) : null}

          <h3 className={css.subtitle}>
            <FormattedMessage id="HeroDrop.new12.billing.chargesTitle" />
          </h3>
          {charges.length > 0 ? (
            <table className={css.charges}>
              <thead>
                <tr>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.new12.billing.date" />
                  </th>
                  <th scope="col">
                    <FormattedMessage id="HeroDrop.new12.billing.amount" />
                  </th>
                  <th scope="col">
                    <span className={css.hidden}>
                      <FormattedMessage id="HeroDrop.new12.billing.receipt" />
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {charges.map((charge, i) => (
                  <tr key={`c-${i}`}>
                    <td>{day(intl, charge.paidAt)}</td>
                    <td>{money(intl, charge.amount, charge.currency)}</td>
                    <td>
                      {charge.receiptUrl ? (
                        <ExternalLink className={css.link} href={charge.receiptUrl}>
                          <FormattedMessage id="HeroDrop.new12.billing.receipt" />
                        </ExternalLink>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className={css.line}>
              <FormattedMessage id="HeroDrop.new12.billing.noCharges" />
            </p>
          )}
          <p className={css.note}>
            <FormattedMessage id="HeroDrop.new12.billing.fromStripe" />
          </p>
        </>
      )}
    </section>
  );
};

export default MembershipBilling;
