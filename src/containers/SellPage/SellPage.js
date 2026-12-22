import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { sellToolsOf } from '../../ducks/capeswapSellTools.duck';
import { getMoneyPercents } from '../../util/capeswapMoney';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { isBadgeGuideOn } from '../../util/capeswapSellerTrust';
import {
  HERO,
  LEGEND,
  ROOKIE,
  isRanksOn,
  rankMonths,
  rankRuleValues,
} from '../../util/capeswapRanks';
import configCapeSwapLaunchMode from '../../config/configCapeSwapLaunchMode';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import configFirsts from '../../config/configFirsts';

import {
  ImportListingsLink,
  Page,
  LayoutSingleColumn,
  NamedLink,
  PolicyPageLink,
  SellLink,
} from '../../components';
import PerkIcon from '../../components/PerkIcon/PerkIcon';
import { BAND_POINTS } from '../../components/CapeSwapAntiSwap/SellerProtectionBand';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './SellPage.module.css';

/**
 * "Start selling": a signed-in member goes to the sell form. A visitor goes to sign up, and
 * after signing up straight on to the sell form (util/capeswapSellLink.js).
 */
const StartSellingLink = () => (
  <SellLink className={css.startButton}>
    <FormattedMessage id="HeroDrop.sellPage.startSelling" />
  </SellLink>
);

/**
 * CapeSwap: the public "Sell on CapeSwap" page, at /sell. A signed-out visitor who clicks Sell
 * anywhere on the site comes here (util/capeswapSellLink.js; the sell form's sign-in redirect
 * points here too, see routeConfiguration.js). A signed-in member who clicks Sell goes straight
 * to the sell form.
 *
 * Who it is for, how selling works in 3 steps, the eBay import and Snap and list, the fee, Seller
 * Protection, seller badges, seller ranks and, while buying is closed (LAUNCH_MODE=sellers_only),
 * the day buyers arrive.
 *
 * Only what works on the site now is mentioned: Snap and list and the eBay import show only when
 * the server says they are on, the US-only line only while US-only shipping is on, the sealed
 * item line only while sealed item protection is on, and the Seller Protection, badge and rank
 * parts only while those pages exist. The numbers come from the settings files.
 *
 * Words: text keys under "HeroDrop.sellPage." in src/translations/en.json.
 *
 * @component
 * @returns {JSX.Element}
 */
const SellPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2 (ANTI_SWAP_PLUS): the anti-swap promises and US-only shipping
  const antiSwapOn = sealedSettings.antiSwap === true;
  // Anti-scam layer 6 (ANTI_SCAM_NO_PARTIAL_PERK): "No partial-refund fishing"
  const noPartialOn = useSelector(antiScamOf).noPartialPerk === true;
  const sellerProtectionOn = useLaunchBasic('sellerProtection');
  // US-only shipping: launch basics Build 1, or the anti-swap rules, which need it too
  const usOnly = useLaunchBasic('usOnly') || antiSwapOn;
  // Snap and list and the eBay import: only while they work on this site
  const tools = useSelector(sellToolsOf);
  const hasTools = tools.snap || tools.import;

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage({ id: 'HeroDrop.sellPage.pageTitle' }, { marketplaceName });
  const description = intl.formatMessage(
    { id: 'HeroDrop.sellPage.pageDescription' },
    { marketplaceName, percent: getMoneyPercents().sellerFee }
  );
  const opensOn =
    formatBuyingOpens(intl, buyingOpens || configCapeSwapLaunchMode.defaultBuyingOpens) || '';
  const { sellerFee } = getMoneyPercents();
  const badges = configCapeSwapTrust.sellerBadges || {};
  const badgesOn = configCapeSwapTrust.switches?.sellerBadges === true;
  const rankRules = rankRuleValues();
  const strong = chunks => <strong>{chunks}</strong>;

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root} data-testid="sell-page">
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.sellPage.title" values={{ marketplaceName }} />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.sellPage.lead" />
            </p>
            {buyingClosed ? (
              <p className={css.buyersArrive} data-testid="sell-page-buyers-arrive">
                <FormattedMessage id="HeroDrop.sellPage.buyersArrive" values={{ date: opensOn }} />
              </p>
            ) : null}
            <div className={css.startRow}>
              <StartSellingLink />
            </div>
          </header>

          <section className={css.section} aria-labelledby="sell-page-how">
            <h2 id="sell-page-how" className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.sellPage.how.title" />
            </h2>
            <ol className={css.steps}>
              <li className={css.step}>
                <span className={css.stepNumber} aria-hidden="true">
                  1
                </span>
                <div className={css.stepBody}>
                  <h3 className={css.stepTitle}>
                    <FormattedMessage id="HeroDrop.sellPage.how.list.title" />
                  </h3>
                  <p className={css.stepText}>
                    <FormattedMessage id="HeroDrop.sellPage.how.list.text" />
                  </p>
                </div>
              </li>
              <li className={css.step}>
                <span className={css.stepNumber} aria-hidden="true">
                  2
                </span>
                <div className={css.stepBody}>
                  <h3 className={css.stepTitle}>
                    <FormattedMessage id="HeroDrop.sellPage.how.sells.title" />
                  </h3>
                  <p className={css.stepText}>
                    <FormattedMessage
                      id="HeroDrop.sellPage.how.sells.text"
                      values={{ days: configFirsts.shipBusinessDays }}
                    />
                  </p>
                  {usOnly ? (
                    <p className={css.stepText} data-testid="sell-page-us-only">
                      <FormattedMessage id="CapeSwapAntiSwap.sellPage.usOnly" />
                    </p>
                  ) : null}
                </div>
              </li>
              <li className={css.step}>
                <span className={css.stepNumber} aria-hidden="true">
                  3
                </span>
                <div className={css.stepBody}>
                  <h3 className={css.stepTitle}>
                    <FormattedMessage id="HeroDrop.sellPage.how.paid.title" />
                  </h3>
                  <p className={css.stepText}>
                    <FormattedMessage id="HeroDrop.sellPage.how.paid.text" />
                  </p>
                </div>
              </li>
            </ol>
          </section>

          {hasTools ? (
            <section className={css.section} aria-labelledby="sell-page-tools">
              <h2 id="sell-page-tools" className={css.sectionTitle}>
                <FormattedMessage id="HeroDrop.sellPage.tools.title" />
              </h2>
              <div className={css.tools}>
                {tools.import ? (
                  <div className={css.tool} data-testid="sell-page-import">
                    <span className={css.iconCircle} data-perk="import">
                      <PerkIcon name="import" size={28} />
                    </span>
                    <div className={css.cardBody}>
                      <h3 className={css.cardTitle}>
                        <FormattedMessage id="HeroDrop.sellPage.import.title" />
                      </h3>
                      <ol className={css.toolSteps}>
                        <li>
                          <FormattedMessage id="HeroDrop.sellPage.import.download" />
                        </li>
                        <li>
                          <FormattedMessage id="HeroDrop.sellPage.import.upload" />
                        </li>
                        <li>
                          <FormattedMessage id="HeroDrop.sellPage.import.check" />
                        </li>
                      </ol>
                      <p className={css.toolNote}>
                        <FormattedMessage id="HeroDrop.sellPage.import.ownOnly" />
                      </p>
                      <ImportListingsLink className={css.textLink}>
                        <FormattedMessage id="HeroDrop.sellPage.import.link" />
                      </ImportListingsLink>
                    </div>
                  </div>
                ) : null}
                {tools.snap ? (
                  <div className={css.tool} data-testid="sell-page-snap">
                    <span className={css.iconCircle} data-perk="snap">
                      <PerkIcon name="snap" size={28} />
                    </span>
                    <div className={css.cardBody}>
                      <h3 className={css.cardTitle}>
                        <FormattedMessage id="HeroDrop.sellPage.snap.title" />
                      </h3>
                      <p className={css.cardText}>
                        <FormattedMessage id="HeroDrop.sellPage.snap.text" />
                      </p>
                      <p className={css.cardText}>
                        <FormattedMessage id="HeroDrop.sellPage.snap.check" />
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className={css.card} aria-labelledby="sell-page-fees">
            <span className={css.iconCircle} data-perk="freeToList">
              <PerkIcon name="freeToList" size={28} />
            </span>
            <div className={css.cardBody}>
              <h2 id="sell-page-fees" className={css.cardTitle}>
                <FormattedMessage id="HeroDrop.sellPage.fees.title" />
              </h2>
              <p className={css.cardText}>
                <FormattedMessage id="HeroDrop.sellPage.fees.free" />
              </p>
              <p className={css.cardText}>
                <FormattedMessage
                  id="HeroDrop.sellPage.fees.cut"
                  values={{ percent: sellerFee, marketplaceName }}
                />
              </p>
              <PolicyPageLink page="fees" className={css.textLink}>
                <FormattedMessage id="HeroDrop.sellPage.fees.link" />
              </PolicyPageLink>
            </div>
          </section>

          <section className={css.card} aria-labelledby="sell-page-protection">
            <span className={css.iconCircle} data-perk="guarantee">
              <PerkIcon name="guarantee" size={28} />
            </span>
            <div className={css.cardBody}>
              <h2 id="sell-page-protection" className={css.cardTitle}>
                <FormattedMessage id="HeroDrop.sellPage.protection.title" />
              </h2>
              <ul className={css.lines}>
                <li>
                  <FormattedMessage id="HeroDrop.sellPage.protection.payFirst" />
                </li>
                <li>
                  <FormattedMessage id="HeroDrop.sellPage.protection.proof" />
                </li>
                {sealedOn ? (
                  <li data-testid="sell-page-sealed-line">
                    <FormattedMessage id="HeroDrop.sellPage.protection.sealed" />
                  </li>
                ) : null}
                {antiSwapOn
                  ? BAND_POINTS.map(point => (
                      <li key={point} data-testid={`sell-page-anti-swap-${point}`}>
                        <FormattedMessage id={`CapeSwapAntiSwap.band.point.${point}`} />
                      </li>
                    ))
                  : null}
                {noPartialOn ? (
                  <li data-testid="sell-page-no-partial">
                    <FormattedMessage id="CapeSwapAntiScam.perk.noPartial" />
                  </li>
                ) : null}
                <li>
                  <FormattedMessage id="HeroDrop.sellPage.protection.rules" />
                </li>
              </ul>
              {sellerProtectionOn ? (
                <NamedLink name="SellerProtectionPage" className={css.textLink}>
                  <FormattedMessage id="HeroDrop.sellPage.protection.link" />
                </NamedLink>
              ) : null}
            </div>
          </section>

          {badgesOn ? (
            <section className={css.card} aria-labelledby="sell-page-badges">
              <span className={css.iconCircle} data-perk="trusted">
                <PerkIcon name="trusted" size={28} />
              </span>
              <div className={css.cardBody}>
                <h2 id="sell-page-badges" className={css.cardTitle}>
                  <FormattedMessage id="HeroDrop.sellPage.badges.title" />
                </h2>
                <p className={css.cardText}>
                  <FormattedMessage id="HeroDrop.sellPage.badges.text" />
                </p>
                <p className={css.cardText}>
                  <FormattedMessage
                    id="HeroDrop.sellPage.badges.firstSales"
                    values={{ count: badges.minCompletedSales }}
                  />
                </p>
                <p className={css.cardText}>
                  <FormattedMessage id="HeroDrop.sellPage.badges.progress" />
                </p>
                {isBadgeGuideOn() ? (
                  <NamedLink name="BadgeGuidePage" className={css.textLink}>
                    <FormattedMessage id="HeroDrop.sellPage.badges.link" />
                  </NamedLink>
                ) : null}
              </div>
            </section>
          ) : null}

          {isRanksOn() ? (
            <section className={css.card} aria-labelledby="sell-page-ranks">
              <span className={css.iconCircle} data-perk="ranks">
                <PerkIcon name="ranks" size={28} />
              </span>
              <div className={css.cardBody} data-testid="sell-page-ranks">
                <h2 id="sell-page-ranks" className={css.cardTitle}>
                  <FormattedMessage id="HeroDrop.sellPage.ranks.title" />
                </h2>
                <p className={css.cardText}>
                  <FormattedMessage
                    id="HeroDrop.sellPage.ranks.text"
                    values={{ months: rankMonths() }}
                  />
                </p>
                <ul className={css.lines}>
                  {[ROOKIE, HERO, LEGEND].map(rank => (
                    <li key={rank}>
                      <FormattedMessage
                        id={`HeroDrop.sellPage.ranks.${rank}`}
                        values={{ ...rankRules[rank], b: strong }}
                      />
                    </li>
                  ))}
                </ul>
                {isBadgeGuideOn() ? (
                  <NamedLink name="BadgeGuidePage" className={css.textLink}>
                    <FormattedMessage id="HeroDrop.badgeGuide.link" />
                  </NamedLink>
                ) : null}
              </div>
            </section>
          ) : null}

          <section className={css.finish} aria-labelledby="sell-page-finish">
            <h2 id="sell-page-finish" className={css.finishTitle}>
              <FormattedMessage id="HeroDrop.sellPage.finish.title" />
            </h2>
            <p className={css.finishText}>
              <FormattedMessage id="HeroDrop.sellPage.finish.text" />
            </p>
            <StartSellingLink />
            <NamedLink name="SellerHelpPage" className={css.textLink}>
              <FormattedMessage id="HeroDrop.sellPage.finish.help" />
            </NamedLink>
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default SellPage;
