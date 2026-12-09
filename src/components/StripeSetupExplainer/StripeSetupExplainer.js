import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';

import css from './StripeSetupExplainer.module.css';

// What Stripe asks a US seller for (fix #30). Checked against Stripe's list for a US account
// with card payments and payouts. CapeSwap already sends Stripe the seller's profile page as
// the website and the business category, so Stripe doesn't ask for those.
const ASKS = ['nameAndContact', 'addressAndBirthday', 'ssn', 'bank'];

/**
 * CapeSwap Stripe setup explainer (fix #30): what Stripe will ask for and why, shown before
 * a seller is sent to Stripe to set up payouts.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className
 * @param {string?} props.headingId id for the heading, so a section can point at it
 * @returns {JSX.Element}
 */
const StripeSetupExplainer = props => {
  const { className, headingId = 'stripe-setup-explainer' } = props;
  return (
    <section className={classNames(css.root, className)} aria-labelledby={headingId}>
      <h2 id={headingId} className={css.title}>
        <FormattedMessage id="HeroDrop.stripeSetup.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.stripeSetup.why" />
      </p>
      <ul className={css.list}>
        {ASKS.map(id => (
          <li key={id}>
            <FormattedMessage id={`HeroDrop.stripeSetup.ask.${id}`} />
          </li>
        ))}
      </ul>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.stripeSetup.business" />
      </p>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.stripeSetup.privacy" />
      </p>
      <p className={css.time}>
        <FormattedMessage id="HeroDrop.stripeSetup.time" />
      </p>
    </section>
  );
};

export default StripeSetupExplainer;
