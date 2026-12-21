import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { getMoneyPercents } from '../../util/capeswapMoney';
import { useAiFeatures } from '../../util/capeswapAi';
import { formatBuyingOpens, useBuyingClosed, useBuyingOpens } from '../../util/capeswapLaunchMode';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { isBadgeGuideOn } from '../../util/capeswapSellerTrust';
import { useMounted } from '../../util/capeswapSafety';
import configCapeSwapLaunchMode from '../../config/configCapeSwapLaunchMode';
import configCapeSwapTrust from '../../config/configCapeSwapTrust';
import configFirsts from '../../config/configFirsts';

import { Page, LayoutSingleColumn, NamedLink, PolicyPageLink } from '../../components';
import PerkIcon from '../../components/PerkIcon/PerkIcon';
import { BAND_POINTS } from '../../components/CapeSwapAntiSwap/SellerProtectionBand';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './SellPage.module.css';

// Where "Start selling" takes a member: the sell form
const SELL_FORM_PATH = '/l/new';

/**
 * "Start selling": a signed-in member goes to the sell form. A visitor goes to sign up, and
 * after signing up straight on to the sell form (the sign-up page returns to "from").
 *
 * @component
 * @param {Object} props
 * @param {boolean} props.isAuthenticated
 * @returns {JSX.Element}
 */
const StartSellingLink = props => {
  const { isAuthenticated } = props;
  return isAuthenticated ? (
    <NamedLink name="NewListingPage" className={css.startButton}>
      <FormattedMessage id="HeroDrop.sellPage.startSelling" />
    </NamedLink>
  ) : (
    <NamedLink
      name="SignupPage"
      to={{ state: { from: SELL_FORM_PATH } }}
      className={css.startButton}
    >
      <FormattedMessage id="HeroDrop.sellPage.startSelling" />
    </NamedLink>
  );
};

/**
 * CapeSwap: the public "Sell on CapeSwap" page, at /sell. A signed-out visitor who clicks Sell
 * anywhere on the site comes here (the sell form's sign-in redirect points here, see
 * routeConfiguration.js). A signed-in member who clicks Sell goes straight to the sell form.
 *
 * Who it is for, how selling works in 3 steps, the fee, Seller Protection, seller badges and,
 * while buying is closed (LAUNCH_MODE=sellers_only), the day buyers arrive.
 *
 * Only what works on the site now is mentioned: Snap and list and eBay import show only when the
 * server says those AI features are on, the sealed item line only while sealed item protection
 * is on, and the Seller Protection and badge links only while those pages exist.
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
  // The server draws every page signed out. Decide "signed in" only after the page wakes up in
  // the browser, or React keeps the server's sign-up link for a member (only the address differs,
  // so it never repairs it).
  const mounted = useMounted();
  const isAuthenticated = useSelector(state => !!state.auth?.isAuthenticated) && mounted;
  const buyingClosed = useBuyingClosed();
  const buyingOpens = useBuyingOpens();
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2 (ANTI_SWAP_PLUS): the anti-swap promises and US-only shipping
  const antiSwapOn = sealedSettings.antiSwap === true;
  // Anti-scam layer 6 (ANTI_SCAM_NO_PARTIAL_PERK): "No partial-refund fishing"
  const noPartialOn = useSelector(antiScamOf).noPartialPerk === true;
  const sellerProtectionOn = useLaunchBasic('sellerProtection');
  const aiFeatures = useAiFeatures();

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
              <StartSellingLink isAuthenticated={isAuthenticated} />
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
                  {aiFeatures.snap ? (
                    <p className={css.stepText} data-testid="sell-page-snap">
                      <FormattedMessage id="HeroDrop.sellPage.how.list.snap" />
                    </p>
                  ) : null}
                  {aiFeatures.import ? (
                    <p className={css.stepText} data-testid="sell-page-import">
                      <FormattedMessage id="HeroDrop.sellPage.how.list.import" />
                    </p>
                  ) : null}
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
                  {antiSwapOn ? (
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

          <section className={css.finish} aria-labelledby="sell-page-finish">
            <h2 id="sell-page-finish" className={css.finishTitle}>
              <FormattedMessage id="HeroDrop.sellPage.finish.title" />
            </h2>
            <p className={css.finishText}>
              <FormattedMessage id="HeroDrop.sellPage.finish.text" />
            </p>
            <StartSellingLink isAuthenticated={isAuthenticated} />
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
