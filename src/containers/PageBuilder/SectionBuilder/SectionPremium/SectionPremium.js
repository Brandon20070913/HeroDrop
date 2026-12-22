import React, { useEffect, useState } from 'react';
import classNames from 'classnames';
import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';

import configHeroDropPremium from '../../../../config/configHeroDropPremium';
import { usePremiumSettings } from '../../../../util/capeswapRewards';
import { FormattedMessage, useIntl } from '../../../../util/reactIntl';
import {
  canShowPremiumJoinButtons,
  getPremiumManageUrlFor,
  getPremiumPagePath,
  getPremiumPerks,
  getPremiumPrices,
  getPremiumRewards,
  isPremiumMember,
  isPremiumOn,
} from '../../../../util/heroDropPremium';
import { isGoldOn } from '../../../../util/heroDropGold';
import { ExternalLink, NamedLink, StickerTag } from '../../../../components';

import GoldHomeCard from './GoldHomeCard';
import css from './SectionPremium.module.css';

// One small line drawing per perk. They are drawn here, so no icon package is needed.
const PERK_ICONS = {
  // a coin with a percent sign
  rewards: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15 9l-6 6" />
      <path d="M9.5 9.5h.01M14.5 14.5h.01" />
    </>
  ),
  // an envelope: the first look is an email
  firstLook: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3.5 7.5L12 13l8.5-5.5" />
    </>
  ),
  // a rosette
  badge: (
    <>
      <circle cx="12" cy="9" r="6" />
      <path d="M8.5 14L7 21.5l5-3 5 3-1.5-7.5" />
    </>
  ),
  // a star
  featured: (
    <path d="M12 3l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1-4.5-4.3 6.1-.8L12 3z" />
  ),
};

const PerkIcon = ({ name }) => (
  <svg
    className={css.perkIcon}
    width="22"
    height="22"
    viewBox="0 0 24 24"
    aria-hidden="true"
    focusable="false"
  >
    {PERK_ICONS[name]}
  </svg>
);

// The check mark in front of "You're a Premium member"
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
 * HeroDrop Premium: the dark panel on the home page, under the New listings shelf.
 *
 * It names the membership, its two prices and its perks, and ends in one of three things:
 * - signed out: a button "Create account to join". It opens the create account page, and that
 *   page sends the new member on to the Premium page afterwards.
 * - signed in: a button "Join Premium" that opens the Premium page.
 * - already a member: "You're a Premium member" and a "Manage membership" link to Stripe.
 *
 * Everything in it comes from config/configHeroDropPremium.js. While Premium is switched off
 * there, this draws nothing. The rewards perk shows only while Rewards is switched on.
 *
 * Beside it (under it on a phone) sits the Gold card, while Gold is switched on
 * (GoldHomeCard.js; Rival Radar, finding 7).
 *
 * Paying is not done here. The Premium page links to Stripe's own payment pages.
 *
 * The home page gives the panel its place by itself. A section with the ID "premium" in
 * Console only moves the panel to that place: its words are not used.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string?} props.sectionId id of the section
 * @param {Object?} props.premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @returns {JSX.Element|null} the panel, or nothing while Premium is switched off
 */
const SectionPremium = props => {
  const {
    sectionId,
    className,
    rootClassName,
    premiumConfig: premiumSettings = configHeroDropPremium,
  } = props;
  // CapeSwap Rewards (new 12, 12): the rewards perk shows while the Rewards switch is on
  const premiumConfig = usePremiumSettings(premiumSettings);
  const intl = useIntl();
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);

  // The server does not look up who is signed in: it draws every visitor as signed out. The
  // browser knows before the page wakes up, and its first drawing must match the server's, or
  // React redraws the whole page. So the button is drawn only once the page runs in the
  // browser, for every visitor. Until then its place is empty.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!isPremiumOn(premiumConfig)) {
    return null;
  }

  const titleId = `${sectionId || 'premium'}-title`;
  const hasGold = isGoldOn();
  const prices = getPremiumPrices(premiumConfig);
  const rewards = getPremiumRewards(premiumConfig);
  const perks = getPremiumPerks(premiumConfig);
  const pagePath = getPremiumPagePath(premiumConfig);
  const showJoin = canShowPremiumJoinButtons(premiumConfig);

  const isWaitingForUser = !mounted;
  const isMember = isAuthenticated && mounted && isPremiumMember(currentUser, premiumConfig);
  // Only a member sees this link. Their email is filled in, so Stripe's page knows who to
  // send the sign-in link to.
  const manageUrl = isMember ? getPremiumManageUrlFor(currentUser, premiumConfig) : null;

  const perkValues = { percent: rewards.premiumPercent, cap: rewards.monthlyCap };

  const action = isWaitingForUser ? null : isMember ? (
    <div className={css.member}>
      <p className={css.memberLine}>
        <IconMember />
        <FormattedMessage id="HeroDrop.premium.panel.member" />
      </p>
      {manageUrl ? (
        <ExternalLink className={css.manage} href={manageUrl}>
          <FormattedMessage id="HeroDrop.premium.panel.manage" />
        </ExternalLink>
      ) : null}
    </div>
  ) : !showJoin ? null : isAuthenticated ? (
    <Link className={css.button} to={pagePath}>
      <FormattedMessage id="HeroDrop.premium.panel.join" />
    </Link>
  ) : (
    // The create account page sends a new member on to the address in "from" afterwards
    <NamedLink className={css.button} name="SignupPage" to={{ state: { from: pagePath } }}>
      <FormattedMessage id="HeroDrop.premium.panel.joinSignedOut" />
    </NamedLink>
  );

  return (
    <section
      id={sectionId}
      className={classNames(rootClassName || css.root, className)}
      aria-labelledby={titleId}
    >
      <div className={classNames(css.content, { [css.withGold]: hasGold })}>
        <div className={css.panel}>
          <div className={css.head}>
            <div className={css.intro}>
              {/* The same sticker members get as their badge. Here it is decoration only. */}
              <StickerTag size="large" className={css.sticker}>
                <span aria-hidden="true">
                  <FormattedMessage id="HeroDrop.premium.badge" />
                </span>
              </StickerTag>
              <h2 id={titleId} className={css.title}>
                <FormattedMessage id="HeroDrop.premium.panel.title" />
              </h2>
              <p className={css.price}>
                <FormattedMessage id="HeroDrop.premium.panel.priceLine" values={prices} />
              </p>
            </div>
            {isWaitingForUser || action ? <div className={css.action}>{action}</div> : null}
          </div>

          <ul
            className={css.perks}
            data-count={perks.length}
            aria-label={intl.formatMessage({ id: 'HeroDrop.premium.panel.perksLabel' })}
          >
            {perks.map(name => (
              <li key={name} className={css.perk}>
                <PerkIcon name={name} />
                <div className={css.perkWords}>
                  <h3 className={css.perkTitle}>
                    <FormattedMessage
                      id={`HeroDrop.premium.perk.${name}.title`}
                      values={perkValues}
                    />
                  </h3>
                  <p className={css.perkText}>
                    <FormattedMessage
                      id={`HeroDrop.premium.perk.${name}.text`}
                      values={perkValues}
                    />
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        {hasGold ? <GoldHomeCard titleId={`${sectionId || 'premium'}-gold-title`} /> : null}
      </div>
    </section>
  );
};

export default SectionPremium;
