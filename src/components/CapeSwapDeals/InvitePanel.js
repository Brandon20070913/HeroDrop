import React, { useState } from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import configFeatures22 from '../../config/configFeatures22';
import configMoney from '../../config/configMoney';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { feeBreakOf } from '../../util/capeswapDeals';
import { INVITE_KEY, INVITED_KEY } from '../../util/capeswapDealsCore';
import { inviteLinkFor } from '../../util/capeswapInvite';
import { ownNoteOf } from '../../util/capeswapOwnNotes';
import { PillButton } from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapDeals.module.css';

const dayOf = (intl, iso) => {
  const date = new Date(iso);
  return isNaN(date.getTime())
    ? ''
    : intl.formatDate(date, { year: 'numeric', month: 'short', day: 'numeric' });
};

/**
 * CapeSwap Seller invite reward (22 features, 29): a seller's invite link, the sellers who
 * joined through it with their progress, and the seller's own lower fee when they have one.
 * Everything shown is what the server saved on the seller's own account.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const InvitePanel = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const currentUser = useSelector(state => state.user?.currentUser);
  const [copied, setCopied] = useState(false);
  const userId = currentUser?.id?.uuid;
  if (!userId) {
    return null;
  }
  const link = inviteLinkFor(config.marketplaceRootURL, userId);
  const needed = configFeatures22.inviteSalesNeeded;
  const numbers = {
    sales: needed,
    percent: configFeatures22.inviteFeePercent,
    usualPercent: configMoney.sellerFeePercent,
    days: configFeatures22.inviteRewardDays,
  };
  const saved = ownNoteOf(currentUser, INVITED_KEY);
  const invited = Object.keys(saved && typeof saved === 'object' ? saved : {})
    .map(id => ({ id, ...saved[id] }))
    .filter(entry => typeof entry.at === 'string')
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const feeBreak = feeBreakOf(currentUser);
  const ownInvite = ownNoteOf(currentUser, INVITE_KEY);

  const copy = () => {
    const done = () => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done, () => {});
    }
  };

  return (
    <section className={css.panel} aria-labelledby="capeswapInviteTitle">
      <h2 id="capeswapInviteTitle" className={css.panelTitle}>
        <FormattedMessage id="HeroDrop.invite.title" />
      </h2>
      <p className={css.text}>
        <FormattedMessage id="HeroDrop.invite.intro" values={numbers} />
      </p>

      <label className={css.fieldLabel} htmlFor="capeswapInviteLink">
        <FormattedMessage id="HeroDrop.invite.linkLabel" />
      </label>
      <div className={css.copyRow}>
        <input
          id="capeswapInviteLink"
          className={css.textInput}
          type="text"
          readOnly
          value={link}
          onFocus={e => e.target.select()}
        />
        <PillButton type="button" onClick={copy}>
          <FormattedMessage id={copied ? 'HeroDrop.invite.copied' : 'HeroDrop.invite.copy'} />
        </PillButton>
      </div>
      <p className={css.note} role="status">
        {copied ? <FormattedMessage id="HeroDrop.invite.copiedLong" /> : null}
      </p>

      {feeBreak ? (
        <p className={css.good}>
          <FormattedMessage
            id="HeroDrop.invite.feeNow"
            values={{ percent: feeBreak.percent, date: dayOf(intl, feeBreak.until) }}
          />
        </p>
      ) : null}
      {ownInvite && !ownInvite.rewardedAt ? (
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.invite.youWereInvited" values={numbers} />
        </p>
      ) : null}

      <h3 className={css.subTitle}>
        <FormattedMessage id="HeroDrop.invite.listTitle" />
      </h3>
      {invited.length === 0 ? (
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.invite.listEmpty" />
        </p>
      ) : (
        <ul className={css.list}>
          {invited.map((entry, i) => {
            const sales = Number.isInteger(entry.sales) ? Math.min(entry.sales, needed) : 0;
            return (
              <li key={entry.id} className={css.listRow}>
                <span className={css.rowMain}>
                  <FormattedMessage
                    id="HeroDrop.invite.listRow"
                    values={{ n: invited.length - i, date: dayOf(intl, entry.at) }}
                  />
                </span>
                <span className={entry.rewardedAt ? css.pillGood : css.pill}>
                  {entry.rewardedAt ? (
                    <FormattedMessage id="HeroDrop.invite.rewarded" />
                  ) : (
                    <FormattedMessage id="HeroDrop.invite.progress" values={{ sales, needed }} />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default InvitePanel;
