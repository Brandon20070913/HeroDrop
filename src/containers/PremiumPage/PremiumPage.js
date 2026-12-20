import React, { useEffect, useState } from 'react';
import classNames from 'classnames';
import { useSelector } from 'react-redux';

import configHeroDropPremium from '../../config/configHeroDropPremium';
import configHeroDropGold from '../../config/configHeroDropGold';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import {
  PREMIUM_PLANS,
  canShowPremiumJoinButtons,
  getPremiumJoinUrl,
  getPremiumManageUrl,
  getPremiumManageUrlFor,
  getPremiumMonthsFree,
  getPremiumPagePath,
  getPremiumPerks,
  getPremiumPrices,
  getPremiumRewards,
  hasPremiumJoinLink,
  isPremiumMember,
  isPremiumOn,
  isPremiumRewardsOn,
} from '../../util/heroDropPremium';
import { isGoldMember, isGoldOn } from '../../util/heroDropGold';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';

import { LayoutSingleColumn, NamedLink, Page, StickerTag } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';

import GoldSection from './GoldSection';
import MembershipBilling from '../../components/CapeSwapNew12/MembershipBilling';
import RewardsBalance from '../../components/CapeSwapNew12/RewardsBalance';
import { usePremiumSettings } from '../../util/capeswapRewards';

import CancelByEmail from './CancelByEmail';
import ManageMembership from './ManageMembership';
import css from './PremiumPage.module.css';

/**
 * HeroDrop Premium: the page that explains the membership and links to Stripe to join.
 *
 * FOR LEGAL REVIEW. Every sentence on this page is a text key that starts with
 * "HeroDrop.premium.page." (and "HeroDrop.premium.perk." for the perk names) in
 * src/translations/en.json. The same sentences are listed for the owner's lawyer, with where
 * each one shows, in herodrop-kit/PREMIUM-WORDING.md. Change wording there and in the text
 * file together, or in Console > Build > Content > Marketplace texts.
 *
 * What the page does:
 * - It reads everything from config/configHeroDropPremium.js.
 * - Paying happens on Stripe's own page. A join button is a plain link to the Stripe payment
 *   link the owner pasted. For a signed-in user the link also carries their HeroDrop user ID
 *   and email, so the owner can match the payment to the account.
 * - A visitor who is signed out is asked to create an account first, and comes back here.
 * - A member sees "You're a Premium member" in place of the join buttons.
 * - While Stripe's customer portal link (manageUrl) is set, "Manage membership" opens it, with
 *   the support email as a second way (ManageMembership.js). Without it the page says who to
 *   email (CancelByEmail.js).
 * - While buying is closed (LAUNCH_MODE) and Rewards is on, a line under the plans says when
 *   the rewards start.
 * - No card field, no payment code and no Stripe key is on this page.
 * - While HeroDrop Gold is switched on (config/configHeroDropGold.js), the Gold card sits
 *   under the Premium price cards. It is its own file, GoldSection.js.
 */

// The terms under "Good to know", in order. "cancel" shows only when the manage link is set.
const TERMS = ['price', 'renewal', 'cancel', 'payment', 'badge'];
// "cancel" names the "Manage membership" button. The older sentence (terms.cancel) named the
// "Manage or cancel membership" link, and Console may still hold its old words, so the new
// sentence has a key of its own.
// "badge": with the manage link set, Stripe's membership webhook marks the account, so the badge
// shows within minutes (terms.badgeSoon). Without it the owner marks accounts by hand, and the
// older sentence ("within 24 hours") stays. A new key, because Console may hold the old words.
const termId = (name, hasManageLink) => {
  if (name === 'cancel') {
    return 'HeroDrop.premium.page.terms.cancelOnline';
  }
  if (name === 'badge' && hasManageLink) {
    return 'HeroDrop.premium.page.terms.badgeSoon';
  }
  return `HeroDrop.premium.page.terms.${name}`;
};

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
 * The Premium page.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @param {Object?} props.goldConfig the Gold settings. Defaults to configHeroDropGold.js
 * @param {Object?} props.staticContext from the server's router, for the "page not found" case
 * @returns {JSX.Element} the page with the site's header and footer
 */
export const PremiumPageComponent = props => {
  const {
    premiumConfig: premiumSettings = configHeroDropPremium,
    goldConfig = configHeroDropGold,
    staticContext,
  } = props;
  // CapeSwap Rewards (new 12, 12): the rewards perk shows while the Rewards switch is on
  const premiumConfig = usePremiumSettings(premiumSettings);
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);
  // CapeSwap launch switch (LAUNCH_MODE): the server sends its answer with the page, so the
  // server's drawing and the browser's agree. Without it buying counts as open.
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();

  // The server does not look up who is signed in: it draws every visitor as signed out. The
  // browser knows before the page wakes up, and its first drawing must match the server's, or
  // React redraws the whole page. So what depends on the visitor (the join buttons, their own
  // Stripe link, the member line) is drawn once the page runs in the browser, for every visitor.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // While Premium is switched off there is no Premium page
  if (!isPremiumOn(premiumConfig)) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const marketplaceName = config.marketplaceName;
  const prices = getPremiumPrices(premiumConfig);
  const rewards = getPremiumRewards(premiumConfig);
  const perks = getPremiumPerks(premiumConfig);
  const monthsFree = getPremiumMonthsFree(premiumConfig);
  const pagePath = getPremiumPagePath(premiumConfig);
  const showJoin = canShowPremiumJoinButtons(premiumConfig);
  const canJoinSomething = PREMIUM_PLANS.some(plan => hasPremiumJoinLink(plan, premiumConfig));

  const isWaitingForUser = !mounted;
  const isMember = isAuthenticated && mounted && isPremiumMember(currentUser, premiumConfig);
  const isGoldMemberNow =
    isAuthenticated && mounted && isGoldOn(goldConfig) && isGoldMember(currentUser, goldConfig);
  const hasManageLink = !!getPremiumManageUrl(premiumConfig);
  // "Pick how you pay" only fits while there is a join button to press
  const canPickPlan = showJoin && canJoinSomething && !isMember;
  const manageUrl = mounted
    ? getPremiumManageUrlFor(isAuthenticated ? currentUser : null, premiumConfig)
    : getPremiumManageUrl(premiumConfig);

  const values = { ...prices, percent: rewards.premiumPercent, cap: rewards.monthlyCap };
  // "5% back starts January 20, when buying opens." while buying is closed and Rewards is on
  const showRewardsStart = buyingClosed && isPremiumRewardsOn(premiumConfig);
  const buyingOpensDate = showRewardsStart ? formatBuyingOpens(intl, buyingOpens) : null;
  const title = intl.formatMessage(
    { id: 'HeroDrop.premium.page.schemaTitle' },
    { marketplaceName }
  );
  // User friction Q8: "a paid membership", true with Gold on or off
  const description = intl.formatMessage({ id: 'HeroDrop.premium.page.metaDescription' }, values);
  const comeBackHere = { state: { from: pagePath } };

  // What sits under the price of one kind of membership
  const planAction = plan => {
    if (isWaitingForUser) {
      return <span className={css.actionPlaceholder} />;
    }
    if (isMember || !hasPremiumJoinLink(plan, premiumConfig)) {
      return null;
    }
    if (!isAuthenticated) {
      return (
        // The create account page sends the visitor back to this page afterwards
        <NamedLink className={css.joinButton} name="SignupPage" to={comeBackHere}>
          <FormattedMessage id="HeroDrop.premium.panel.joinSignedOut" />
        </NamedLink>
      );
    }
    const joinUrl = getPremiumJoinUrl(plan, currentUser, premiumConfig);
    return joinUrl ? (
      // A plain link to Stripe's own payment page, in this tab. Stripe sends the member back
      // to the welcome page afterwards.
      <a className={css.joinButton} href={joinUrl}>
        <FormattedMessage id={`HeroDrop.premium.page.plan.${plan}.join`} />
      </a>
    ) : null;
  };

  const terms = TERMS.filter(name => name !== 'cancel' || hasManageLink);

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <div className={css.titleBlock}>
            <StickerTag size="large" className={css.sticker}>
              <span aria-hidden="true">
                <FormattedMessage id="HeroDrop.premium.badge" />
              </span>
            </StickerTag>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.premium.page.title" />
            </h1>
            <p className={css.intro}>
              {/* "One paid membership" is only true while Gold is off */}
              <FormattedMessage
                id={
                  isGoldOn(goldConfig)
                    ? 'HeroDrop.gold.page.premiumIntro'
                    : 'HeroDrop.premium.page.intro'
                }
                values={values}
              />
            </p>
          </div>

          {isMember ? (
            <div className={css.memberBox}>
              <p className={css.memberLine}>
                <IconMember />
                <FormattedMessage id="HeroDrop.premium.panel.member" />
              </p>
              {manageUrl ? (
                <ManageMembership manageUrl={manageUrl} />
              ) : (
                <p className={css.underPlans}>
                  <CancelByEmail linkClassName={css.textLink} />
                </p>
              )}
            </div>
          ) : null}

          {/* CapeSwap new 12 (8): when the membership renews and what was charged */}
          <MembershipBilling
            isSignedIn={isAuthenticated && mounted}
            isMember={isMember || isGoldMemberNow}
          />

          {/* CapeSwap new 12 (12): the member's rewards balance, while Rewards is on */}
          <RewardsBalance isSignedIn={isAuthenticated && mounted} isPremiumMember={isMember} />

          <section className={css.section} aria-labelledby="premium-plans-title">
            <h2 id="premium-plans-title" className={css.sectionTitle}>
              <FormattedMessage
                id={
                  canPickPlan
                    ? 'HeroDrop.premium.page.plansTitle'
                    : 'HeroDrop.premium.page.pricesTitle'
                }
              />
            </h2>
            <ul className={css.plans}>
              {PREMIUM_PLANS.map(plan => {
                const action = planAction(plan);
                // A join button is on the card (not its empty place while the page wakes up)
                const showsJoin = !isWaitingForUser && !!action;
                return (
                  <li key={plan} className={classNames(css.plan, css[`plan_${plan}`])}>
                    <div className={css.planHead}>
                      <h3 className={css.planName}>
                        <FormattedMessage id={`HeroDrop.premium.page.plan.${plan}.name`} />
                      </h3>
                      {plan === 'yearly' && monthsFree > 0 ? (
                        <StickerTag className={css.planSticker}>
                          <FormattedMessage
                            id="HeroDrop.premium.page.monthsFree"
                            values={{ count: monthsFree }}
                          />
                        </StickerTag>
                      ) : null}
                    </div>
                    <p className={css.planPrice}>
                      <span className={css.planAmount}>{prices[plan]}</span>{' '}
                      <span className={css.planPer}>
                        <FormattedMessage id={`HeroDrop.premium.page.plan.${plan}.per`} />
                      </span>
                    </p>
                    {action ? <div className={css.planAction}>{action}</div> : null}
                    <p className={css.planTerms}>
                      <FormattedMessage id={`HeroDrop.premium.page.plan.${plan}.terms`} />
                    </p>
                    {showsJoin && hasManageLink ? (
                      <p className={css.planTerms}>
                        <FormattedMessage id="HeroDrop.premium.page.cancelOnline" />
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            {/* User friction #36: how to cancel, before joining, while there is no portal link */}
            {!isMember && !hasManageLink ? (
              <p className={css.underPlans}>
                <CancelByEmail linkClassName={css.textLink} />
              </p>
            ) : null}
            {!isMember && !isWaitingForUser && showJoin && canJoinSomething ? (
              <p className={css.underPlans}>
                <FormattedMessage id="HeroDrop.premium.page.payNote" />
                {!isAuthenticated ? (
                  <>
                    {' '}
                    <FormattedMessage id="HeroDrop.premium.page.signInQuestion" />{' '}
                    <NamedLink className={css.textLink} name="LoginPage" to={comeBackHere}>
                      <FormattedMessage id="HeroDrop.premium.page.signInLink" />
                    </NamedLink>
                  </>
                ) : null}
              </p>
            ) : null}
            {!isMember && !isWaitingForUser && showJoin && !canJoinSomething ? (
              <p className={css.underPlans}>
                <FormattedMessage id="HeroDrop.premium.page.notOpen" />
              </p>
            ) : null}
            {/* CapeSwap launch switch: rewards are earned on orders, and there are none yet */}
            {showRewardsStart ? (
              <p className={css.underPlans}>
                <FormattedMessage
                  id={
                    buyingOpensDate
                      ? 'HeroDrop.premium.page.rewardsStart'
                      : 'HeroDrop.premium.page.rewardsStartNoDate'
                  }
                  values={{ percent: rewards.premiumPercent, date: buyingOpensDate }}
                />
              </p>
            ) : null}
          </section>

          {/* HeroDrop Gold: nothing while Gold is switched off */}
          <GoldSection
            goldConfig={goldConfig}
            isAuthenticated={isAuthenticated}
            currentUser={currentUser}
            mounted={mounted}
            pagePath={pagePath}
            showJoin={showJoin}
            rewardsOn={isPremiumRewardsOn(premiumConfig)}
          />

          <section className={css.section} aria-labelledby="premium-perks-title">
            <h2 id="premium-perks-title" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.premium.page.perksTitle" />
            </h2>
            <ul className={css.perks} data-count={perks.length}>
              {perks.map(name => (
                <li key={name} className={css.perk}>
                  <h3 className={css.perkTitle}>
                    <FormattedMessage id={`HeroDrop.premium.perk.${name}.title`} values={values} />
                  </h3>
                  <p className={css.perkText}>
                    <FormattedMessage
                      id={`HeroDrop.premium.page.perk.${name}.text`}
                      values={values}
                    />
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className={css.section} aria-labelledby="premium-terms-title">
            <h2 id="premium-terms-title" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.premium.page.termsTitle" />
            </h2>
            <ul className={css.terms}>
              {terms.map(name => (
                <li key={name} className={css.term}>
                  <FormattedMessage id={termId(name, hasManageLink)} values={values} />
                </li>
              ))}
            </ul>
            <ManageMembership
              manageUrl={manageUrl}
              note={<FormattedMessage id="HeroDrop.premium.page.manageNote" />}
            />
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

const PremiumPage = props => <PremiumPageComponent {...props} />;

export default PremiumPage;
