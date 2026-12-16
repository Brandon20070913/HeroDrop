import React from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoney } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { useRewardsBalance } from '../../util/capeswapRewards';

// The same gray card as "Your billing" on the Premium page (no new style file)
import css from './MembershipBilling.module.css';

const { Money } = sdkTypes;

const usd = (intl, cents) =>
  Number.isInteger(cents) ? formatMoney(intl, new Money(cents, 'USD')) : null;

/**
 * CapeSwap new 12, feature 12: "Your CapeSwap Rewards" on the Premium page. The signed-in
 * member's balance (worked out by the server from their own orders), how to use it, and what
 * they earned this month against the monthly cap.
 *
 * Drawn only in the browser after the page wakes up (the server draws everyone signed out), and
 * only while Rewards is on. Shown to a Premium member, and to anyone with rewards left to use.
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isSignedIn
 * @param {boolean} props.isPremiumMember
 * @returns {JSX.Element|null}
 */
const RewardsBalance = props => {
  const { isSignedIn, isPremiumMember } = props;
  const intl = useIntl();
  const answer = useRewardsBalance(isSignedIn === true);

  if (!answer) {
    return null;
  }
  const balanceCents = answer.balanceCents;
  const hasBalance = !answer.failed && balanceCents > 0;
  if (!isPremiumMember && !hasBalance) {
    return null;
  }

  return (
    <section className={css.root} aria-labelledby="capeswap-rewards-title">
      <h2 id="capeswap-rewards-title" className={css.title}>
        <FormattedMessage id="HeroDrop.new12.rewards.title" />
      </h2>
      {answer.failed ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.new12.rewards.failed" />
        </p>
      ) : (
        <>
          <p className={css.membershipName}>
            <FormattedMessage
              id="HeroDrop.new12.rewards.balance"
              values={{ amount: <span translate="no">{usd(intl, balanceCents)}</span> }}
            />
          </p>
          <p className={css.line}>
            <FormattedMessage id="HeroDrop.new12.rewards.howToUse" />
          </p>
          {answer.monthlyCapCents > 0 ? (
            <p className={css.note}>
              <FormattedMessage
                id="HeroDrop.new12.rewards.thisMonth"
                values={{
                  amount: usd(intl, answer.earnedThisMonthCents || 0),
                  cap: usd(intl, answer.monthlyCapCents),
                }}
              />
            </p>
          ) : null}
        </>
      )}
    </section>
  );
};

export default RewardsBalance;
