import React from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { types as sdkTypes } from '../../util/sdkLoader';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import { isBadgeGuideOn, isSellerBadgesOn } from '../../util/capeswapSellerTrust';
import { isBuyerBadgesOn } from '../../util/capeswapBuyerTrust';
import { isLeaderboardsOn, isRanksOn, HERO, LEGEND, ROOKIE } from '../../util/capeswapRanks';
import { useOffersOn } from '../../util/capeswapOffers';

import { LayoutSingleColumn, NamedLink, Page } from '../../components';
import {
  BadgeSign,
  ORIGIN_STORY,
  badgeMeaningId,
  badgeNameId,
  ruleValues,
  useBadgeWords,
} from '../../components/CapeSwapSellerTrust/SellerTrust';
import {
  BuyerBadgeSign,
  buyerBadgeMeaningId,
  buyerBadgeNameId,
} from '../../components/CapeSwapSellerTrust/BuyerBadges';
import { useFirstsPrice } from '../../components/CapeSwapFirsts/firstsPrice';
import RankFrame from '../../components/CapeSwapRank/RankFrame';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../NotFoundPage/NotFoundPage';

import css from './BadgeGuidePage.module.css';

const { Money } = sdkTypes;

// Days as whole months, for "the last 12 months"
const monthsOf = days => Math.max(1, Math.round(days / 30.4));

/**
 * The numbers each buyer badge's rule names, read from the config so the words follow the
 * rules. The amount goes through the currency picker.
 */
const buyerRuleValues = formatPrice => {
  const b = configCapeSwapTrust.buyerBadges || {};
  return {
    'good-citizen': { orders: b.goodCitizenMinOrders, months: monthsOf(b.cleanRecordDays) },
    'lightning-hands': { last: b.lightningHandsLastOrders, days: b.lightningHandsMaxDays },
    completionist: { orders: b.completionistOrders, days: b.completionistDays },
    'billionaire-by-day': {
      amount: formatPrice(new Money(Math.round(b.bigSpenderMinUsd * 100), 'USD')),
      days: b.bigSpenderDays,
    },
    eyewitness: { min: b.eyewitnessMinReviewed, last: b.eyewitnessLastOrders },
  };
};

const rankRuleValues = () => {
  const r = configCapeSwapTrust.ranks || {};
  return {
    [ROOKIE]: { sales: r.hero?.sellerSales, orders: r.hero?.buyerOrders },
    [HERO]: {
      sales: r.hero?.sellerSales,
      percent: r.hero?.sellerMinPositivePercent,
      orders: r.hero?.buyerOrders,
    },
    [LEGEND]: {
      sales: r.legend?.sellerSales,
      percent: r.legend?.sellerMinPositivePercent,
      fakes: r.legend?.sellerMaxConfirmedFakes,
      orders: r.legend?.buyerOrders,
    },
  };
};

/**
 * One badge: its sign, fun name, plain meaning and rule
 */
// Pre-launch fix 1: a checkout that was started and never paid (the payment expired) does not
// count against a buyer any more, so the words no longer say "unpaid orders". What still breaks
// a clean record: a denied claim and, while offers are on, an accepted offer left unpaid. New
// keys, because texts set in Console win over en.json.
const GOOD_CITIZEN_RULE_IDS = {
  offers: 'HeroDrop.buyerBadges.rule.goodCitizenOffers',
  plain: 'HeroDrop.buyerBadges.rule.goodCitizenClaims',
};
const RANKS_SMALL_PRINT_IDS = {
  offers: 'HeroDrop.badgeGuide.ranksSmallPrintOffers',
  plain: 'HeroDrop.badgeGuide.ranksSmallPrintClaims',
};
const buyerRuleIdOf = (id, offersOn) =>
  id === 'good-citizen'
    ? GOOD_CITIZEN_RULE_IDS[offersOn ? 'offers' : 'plain']
    : `HeroDrop.buyerBadges.rule.${id}`;

const BadgeRow = ({ sign, nameId, meaningId, rule, label }) => (
  <li className={classNames(css.badge, { [css.badgeLabel]: label })}>
    {sign}
    <div className={css.badgeText}>
      <p className={css.badgeNameRow}>
        <span className={css.badgeName}>
          <FormattedMessage id={nameId} />
        </span>
        {meaningId ? (
          <span className={css.badgeMeaning}>
            <FormattedMessage id={meaningId} />
          </span>
        ) : null}
      </p>
      <p className={css.badgeRule}>{rule}</p>
    </div>
  </li>
);

const SellerBadges = () => {
  const values = ruleValues();
  // Launch basics, Build 3: "ID checked" and its one sentence
  const words = useBadgeWords();
  const order = configCapeSwapTrust.sellerBadges?.order || [];
  return (
    <section className={css.section} aria-labelledby="guide-seller-title">
      <h2 id="guide-seller-title" className={css.sectionTitle}>
        <FormattedMessage id="HeroDrop.badgeGuide.sellerTitle" />
      </h2>
      <p className={css.sectionNote}>
        <FormattedMessage id="HeroDrop.badgeGuide.sellerNote" />
      </p>
      <ul className={css.badges}>
        {order.map(id => (
          <BadgeRow
            key={id}
            sign={<BadgeSign id={id} />}
            nameId={words.nameId(id)}
            meaningId={words.meaningId(id)}
            rule={<FormattedMessage id={words.ruleId(id)} values={values[id]} />}
          />
        ))}
        <BadgeRow
          label
          sign={<BadgeSign id={ORIGIN_STORY} />}
          nameId={badgeNameId(ORIGIN_STORY)}
          meaningId={badgeMeaningId(ORIGIN_STORY)}
          rule={
            <FormattedMessage
              id="HeroDrop.badgeGuide.originStoryRule"
              values={{ sales: configCapeSwapTrust.sellerBadges?.newSellerUntilSales }}
            />
          }
        />
      </ul>
    </section>
  );
};

const BuyerBadges = () => {
  const intl = useIntl();
  const formatPrice = useFirstsPrice(intl);
  const values = buyerRuleValues(formatPrice);
  const order = configCapeSwapTrust.buyerBadges?.order || [];
  const offersOn = useOffersOn();
  return (
    <section className={css.section} aria-labelledby="guide-buyer-title">
      <h2 id="guide-buyer-title" className={css.sectionTitle}>
        <FormattedMessage id="HeroDrop.badgeGuide.buyerTitle" />
      </h2>
      <p className={css.sectionNote}>
        <FormattedMessage id="HeroDrop.badgeGuide.buyerNote" />
      </p>
      <ul className={css.badges}>
        {order.map(id => (
          <BadgeRow
            key={id}
            sign={<BuyerBadgeSign id={id} />}
            nameId={buyerBadgeNameId(id)}
            meaningId={buyerBadgeMeaningId(id)}
            rule={<FormattedMessage id={buyerRuleIdOf(id, offersOn)} values={values[id]} />}
          />
        ))}
      </ul>
    </section>
  );
};

// A sample photo inside each rank's frame (no member: just the frame's look)
const sampleMemberOf = rank => ({
  id: { uuid: `sample-${rank}` },
  type: 'user',
  attributes: { profile: { metadata: { rank: { level: rank } } } },
});

const Ranks = () => {
  const values = rankRuleValues();
  const order = configCapeSwapTrust.ranks?.order || [ROOKIE, HERO, LEGEND];
  const months = monthsOf(configCapeSwapTrust.ranks?.days || 365);
  const offersOn = useOffersOn();
  return (
    <section className={css.section} aria-labelledby="guide-ranks-title">
      <h2 id="guide-ranks-title" className={css.sectionTitle}>
        <FormattedMessage id="HeroDrop.badgeGuide.ranksTitle" />
      </h2>
      <p className={css.sectionNote}>
        <FormattedMessage id="HeroDrop.badgeGuide.ranksNote" values={{ months }} />
      </p>
      <ul className={css.ranks}>
        {order.map(rank => (
          <li key={rank} className={classNames(css.rank, css[`rank_${rank}`])}>
            <div className={css.rankHead}>
              <RankFrame user={sampleMemberOf(rank)} size="medium">
                <span className={css.sample} aria-hidden="true" />
              </RankFrame>
              <div>
                <h3 className={css.rankName}>
                  <FormattedMessage id={`HeroDrop.rank.${rank}`} />
                </h3>
                <p className={css.rankTagline}>
                  <FormattedMessage id={`HeroDrop.badgeGuide.rank.${rank}.tagline`} />
                </p>
              </div>
            </div>
            <ul className={css.rankRules}>
              <li>
                <FormattedMessage
                  id={`HeroDrop.badgeGuide.rank.${rank}.sellers`}
                  values={values[rank]}
                />
              </li>
              <li>
                <FormattedMessage
                  id={`HeroDrop.badgeGuide.rank.${rank}.buyers`}
                  values={values[rank]}
                />
              </li>
            </ul>
            {rank !== ROOKIE ? (
              <p className={css.rankPerks}>
                <FormattedMessage id={`HeroDrop.badgeGuide.rank.${rank}.perks`} />
              </p>
            ) : null}
            {rank === LEGEND ? (
              <NamedLink name="HallOfFamePage" className={css.rankLink}>
                <FormattedMessage id="HeroDrop.badgeGuide.hallOfFameLink" />
              </NamedLink>
            ) : null}
          </li>
        ))}
      </ul>
      <p className={css.smallPrint}>
        <FormattedMessage
          id={RANKS_SMALL_PRINT_IDS[offersOn ? 'offers' : 'plain']}
          values={{ months }}
        />
      </p>
      {/* 6-4 This month's leaderboards, on the Hall of Fame page */}
      {isLeaderboardsOn() ? (
        <NamedLink name="HallOfFamePage" to={{ hash: '#leaderboards' }} className={css.rankLink}>
          <FormattedMessage id="HeroDrop.badgeGuide.leaderboardsLink" />
        </NamedLink>
      ) : null}
    </section>
  );
};

/**
 * CapeSwap trust rebuild (6-1): the badge guide. Seller badges and buyer badges, each with its
 * fun name, its plain meaning and its rule, then the three ranks. The names come from the name
 * set the config picks (badgeNameSet), the same as on the listing page and the profile; every
 * number in a rule comes from configCapeSwapTrust.js.
 */
const BadgeGuidePage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const intl = useIntl();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  if (!isBadgeGuideOn() || (!isSellerBadgesOn() && !isBuyerBadgesOn() && !isRanksOn())) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const title = intl.formatMessage(
    { id: 'HeroDrop.badgeGuide.pageTitle' },
    { marketplaceName: config.marketplaceName }
  );
  const description = intl.formatMessage({ id: 'HeroDrop.badgeGuide.pageDescription' });

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <span className={css.eyebrow}>
              <FormattedMessage id="HeroDrop.badgeGuide.eyebrow" />
            </span>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.badgeGuide.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.badgeGuide.lead" />
            </p>
          </header>
          {isSellerBadgesOn() ? <SellerBadges /> : null}
          {isBuyerBadgesOn() ? <BuyerBadges /> : null}
          {isRanksOn() ? <Ranks /> : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default BadgeGuidePage;
