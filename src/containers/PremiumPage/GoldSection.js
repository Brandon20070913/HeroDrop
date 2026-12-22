import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import configHeroDropGold from '../../config/configHeroDropGold';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { getMoneyPercents } from '../../util/capeswapMoney';
import {
  GOLD_ANCHOR,
  getGoldBreakEvenInCents,
  getGoldExample,
  getGoldJoinUrl,
  getGoldManageUrl,
  getGoldManageUrlFor,
  getGoldPercents,
  getGoldPrices,
  goldSavingsFromOrders,
  hasGoldJoinLink,
  isGoldMember,
  isGoldOn,
  loadGoldOrders,
} from '../../util/heroDropGold';
import { isGrandOpeningPromoOn } from '../../util/heroDropPromo';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';

import { NamedLink, StickerTag } from '../../components';
import GrandOpeningTermsLink from '../../components/GrandOpeningTermsLink/GrandOpeningTermsLink';

import CancelByEmail from './CancelByEmail';
import ManageMembership from './ManageMembership';
import css from './GoldSection.module.css';

const { Money } = sdkTypes;

/**
 * HeroDrop Gold: the Gold card on the membership page.
 *
 * FOR LEGAL REVIEW. Every sentence of this card is a text key that starts with
 * "HeroDrop.gold.page." in src/translations/en.json. The same sentences are listed for the
 * owner, with where each one shows, in herodrop-kit/GOLD-REPORT.md.
 *
 * What the card does:
 * - It reads everything from config/configHeroDropGold.js, and shows nothing while Gold is
 *   switched off there.
 * - Paying happens on Stripe's own page. The join button is a plain link to the Stripe
 *   payment link the owner pasted. For a signed-in user the link also carries their HeroDrop
 *   user ID and email, so the owner can match the payment to the account.
 * - A button whose link is empty is not shown.
 * - A visitor who is signed out is asked to create an account first, and comes back here.
 * - A member sees "You're a Gold member" in place of the join button.
 * - While buying is closed (LAUNCH_MODE), there is no join button: the card says joining Gold
 *   opens when buying opens. Once buying is open the button is back.
 * - While Stripe's customer portal link (manageUrl) is set, "Manage membership" opens it, with
 *   the support email as a second way (ManageMembership.js).
 * - No card field, no payment code and no Stripe key is on this page.
 * - The card only SHOWS the savings. What a buyer pays is worked out by the server at checkout.
 */

const IconMember = () => (
  <svg
    className={css.memberIcon}
    width="22"
    height="22"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    <circle className={css.memberIconDisc} cx="12" cy="12" r="11" />
    <path className={css.memberIconCheck} d="M7 12.4l3.3 3.3L17 9" />
  </svg>
);

/**
 * @component
 * @param {Object} props
 * @param {Object?} props.goldConfig the Gold settings. Defaults to configHeroDropGold.js
 * @param {boolean} props.isAuthenticated true when the visitor is signed in
 * @param {Object?} props.currentUser the signed-in user
 * @param {boolean} props.mounted true once the page runs in the browser. The server draws every
 *   visitor as signed out
 * @param {string} props.pagePath the address of the membership page, for example "/premium"
 * @param {boolean} props.showJoin false hides the join button (the site-wide switch for
 *   buttons that lead to a payment, in config/configHeroDropPremium.js)
 * @param {boolean} props.rewardsOn true while the site may talk about HeroDrop Rewards
 * @returns {JSX.Element|null} the Gold card, or nothing while Gold is switched off
 */
const GoldSection = props => {
  const {
    goldConfig = configHeroDropGold,
    isAuthenticated,
    currentUser,
    mounted,
    pagePath,
    showJoin,
    rewardsOn,
  } = props;
  const intl = useIntl();
  const dispatch = useDispatch();
  // CapeSwap launch switch (LAUNCH_MODE): Gold saves on orders, so joining waits for buying.
  // Without the server's answer (tests, the style guide) buying counts as open.
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();

  // Fix #27 of the "50 fixes" job: what Gold would have saved a signed-in buyer who isn't a
  // member, from their own paid orders of the last 12 months. Nothing shows until it is known.
  const [pastSaving, setPastSaving] = useState(null);
  const canShowPastSaving =
    isGoldOn(goldConfig) &&
    mounted &&
    isAuthenticated &&
    !!currentUser?.id &&
    !isGoldMember(currentUser, goldConfig);
  useEffect(() => {
    let active = true;
    if (canShowPastSaving) {
      Promise.resolve(dispatch(loadGoldOrders()))
        .then(orders => {
          if (active) {
            setPastSaving(goldSavingsFromOrders(orders, { now: new Date(), settings: goldConfig }));
          }
        })
        .catch(() => {
          // No line when the orders can't be read
        });
    }
    return () => {
      active = false;
    };
  }, [canShowPastSaving, dispatch, goldConfig]);

  if (!isGoldOn(goldConfig)) {
    return null;
  }

  const usd = amountInCents => formatMoneyShort(intl, new Money(amountInCents, 'USD'));

  const { gold: percent } = getGoldPercents(goldConfig);
  const { yearlyInCents, monthlyInCents } = getGoldPrices(goldConfig);
  const example = getGoldExample(goldConfig);
  const breakEvenInCents = getGoldBreakEvenInCents(goldConfig);

  // Until the page runs in the browser, the button's place is kept empty for every visitor, so
  // the server's drawing and the browser's first one are the same
  const isWaitingForUser = !mounted;
  const isMember = isAuthenticated && mounted && isGoldMember(currentUser, goldConfig);
  const canJoin = showJoin && hasGoldJoinLink(goldConfig);
  const manageUrl = mounted
    ? getGoldManageUrlFor(isAuthenticated ? currentUser : null, goldConfig)
    : getGoldManageUrl(goldConfig);
  const hasManageLink = !!getGoldManageUrl(goldConfig);

  const values = {
    percent,
    sellerFee: getMoneyPercents().sellerFee,
    yearly: yearlyInCents ? usd(yearlyInCents) : '',
  };

  // CapeSwap launch switch: "Opens January 20" in place of the join button while buying is
  // closed. The same for every visitor, so the server draws it too; a member's own line takes its
  // place once the page runs in the browser.
  const opensOn = formatBuyingOpens(intl, buyingOpens);
  const showsOpens = buyingClosed && showJoin && !isMember;

  // What sits under the price: the member line, "Opens January 20", the join button, or nothing
  const action = () => {
    if (showsOpens) {
      return (
        <p className={css.opens}>
          {opensOn ? (
            <FormattedMessage id="HeroDrop.gold.opensOn" values={{ date: opensOn }} />
          ) : (
            <FormattedMessage id="HeroDrop.gold.opensWithBuyingOnly" />
          )}
        </p>
      );
    }
    if (isWaitingForUser) {
      return <span className={css.actionPlaceholder} />;
    }
    if (isMember) {
      return (
        <p className={css.memberLine}>
          <IconMember />
          <FormattedMessage id="HeroDrop.gold.page.member" />
        </p>
      );
    }
    if (buyingClosed || !canJoin) {
      return null;
    }
    if (!isAuthenticated) {
      return (
        // The create account page sends the visitor back to this card afterwards
        <NamedLink
          className={css.joinButton}
          name="SignupPage"
          to={{ state: { from: `${pagePath}#${GOLD_ANCHOR}` } }}
        >
          <FormattedMessage id="HeroDrop.gold.page.joinSignedOut" />
        </NamedLink>
      );
    }
    const joinUrl = getGoldJoinUrl(currentUser, goldConfig);
    return joinUrl ? (
      // A plain link to Stripe's own payment page, in this tab
      <a className={css.joinButton} href={joinUrl}>
        <FormattedMessage id="HeroDrop.gold.page.join" />
      </a>
    ) : null;
  };
  const actionElement = action();
  // A join button is on the card (not the member line, nor its empty place while the page
  // wakes up)
  const showsJoin = !isWaitingForUser && !isMember && !buyingClosed && !!actionElement;

  // The small print under the card, in order
  // User friction Q6: "oneDiscountAny" names every kind of discount, as the server's rule is
  const notes = [
    'oneDiscountAny',
    'sellerFee',
    // With the manage link set, Stripe's membership webhook marks the account within minutes
    // ("startSoon"). Without it the owner marks accounts by hand ("start": within 24 hours).
    hasManageLink ? 'startSoon' : 'start',
    'separate',
    ...(rewardsOn ? ['rewards'] : []),
    'payment',
    // "cancelOnline" names the "Manage membership" button. The older note ("cancel") named the
    // "Manage or cancel Gold membership" link, and Console may still hold its old words.
    ...(hasManageLink ? ['cancelOnline'] : []),
  ];

  return (
    <section id={GOLD_ANCHOR} className={css.root} aria-labelledby="gold-title">
      <div className={css.card}>
        <div className={css.main}>
          <div className={css.head}>
            <StickerTag size="large" className={css.sticker}>
              <span aria-hidden="true">
                <FormattedMessage id="HeroDrop.gold.badge" />
              </span>
            </StickerTag>
            <h2 id="gold-title" className={css.title}>
              <FormattedMessage id="HeroDrop.gold.page.title" />
            </h2>
          </div>
          <p className={css.intro}>
            <FormattedMessage id="HeroDrop.gold.page.intro" values={values} />
          </p>

          {monthlyInCents ? (
            <>
              <p className={css.price}>
                <span className={css.amount}>{usd(monthlyInCents)}</span>{' '}
                <span className={css.per}>
                  <FormattedMessage id="HeroDrop.gold.page.perMonth" />
                </span>
              </p>
              <p className={css.yearly}>
                <FormattedMessage id="HeroDrop.gold.page.yearlyLine" values={values} />
              </p>
            </>
          ) : yearlyInCents ? (
            <p className={css.price}>
              <span className={css.amount}>{usd(yearlyInCents)}</span>{' '}
              <span className={css.per}>
                <FormattedMessage id="HeroDrop.gold.page.perYear" />
              </span>
            </p>
          ) : null}

          {actionElement ? <div className={css.action}>{actionElement}</div> : null}
          <p className={css.terms}>
            <FormattedMessage id="HeroDrop.gold.page.terms" />
          </p>
          {showsJoin && hasManageLink ? (
            <p className={css.terms}>
              <FormattedMessage id="HeroDrop.premium.page.cancelOnline" />
            </p>
          ) : null}
          {!isMember && !isWaitingForUser && showJoin && !canJoin && !buyingClosed ? (
            <p className={css.notOpen}>
              <FormattedMessage id="HeroDrop.gold.page.notOpen" />
            </p>
          ) : null}
          {manageUrl ? (
            <ManageMembership className={css.manage} manageUrl={manageUrl} />
          ) : isMember ? (
            // User friction #36: no portal link yet, so who to write to (others see it under
            // the Premium plans)
            <p className={css.manage}>
              <CancelByEmail linkClassName={css.textLink} />
            </p>
          ) : null}
        </div>

        <div className={css.side}>
          <h3 className={css.feeTitle}>
            <FormattedMessage id="HeroDrop.gold.page.discount.title" values={values} />
          </h3>
          <p className={css.feeText}>
            <FormattedMessage id="HeroDrop.gold.page.discount.text" values={values} />
          </p>
          {breakEvenInCents ? (
            <p className={css.feeText}>
              <FormattedMessage
                id="HeroDrop.gold.page.breakEven"
                values={{ amount: usd(breakEvenInCents) }}
              />
            </p>
          ) : null}
          {canShowPastSaving && pastSaving && pastSaving.savingInCents > 0 ? (
            <p className={css.pastSaving}>
              <FormattedMessage
                id="HeroDrop.gold.page.pastSaving"
                values={{ amount: usd(pastSaving.savingInCents) }}
              />
            </p>
          ) : null}

          {example ? (
            <div className={css.example}>
              <h3 className={css.exampleTitle}>
                <FormattedMessage
                  id="HeroDrop.gold.page.example.title"
                  values={{ price: usd(example.priceInCents) }}
                />
              </h3>
              <dl className={css.exampleList}>
                <div className={css.exampleRow}>
                  <dt>
                    <FormattedMessage id="HeroDrop.gold.page.example.itemPrice" />
                  </dt>
                  <dd>{usd(example.priceInCents)}</dd>
                </div>
                <div className={css.exampleRow}>
                  <dt>
                    <FormattedMessage id="HeroDrop.gold.page.example.saving" />
                  </dt>
                  <dd>−{usd(example.savingInCents)}</dd>
                </div>
                <div className={css.exampleSaving}>
                  <dt>
                    <FormattedMessage id="HeroDrop.gold.page.example.goldPrice" />
                  </dt>
                  <dd>{usd(example.goldPriceInCents)}</dd>
                </div>
              </dl>
            </div>
          ) : null}
        </div>
      </div>

      <ul className={css.notes}>
        {notes.map(name => (
          <li key={name} className={css.note}>
            <FormattedMessage id={`HeroDrop.gold.page.note.${name}`} values={values} />
            {name === 'oneDiscountAny' && isGrandOpeningPromoOn() ? (
              <>
                {' '}
                <GrandOpeningTermsLink />
              </>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default GoldSection;
