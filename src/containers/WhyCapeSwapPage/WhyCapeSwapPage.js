import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { formatMoneyShort } from '../../util/currency';
import { types as sdkTypes } from '../../util/sdkLoader';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import { getPremiumRewards, isPremiumOn } from '../../util/heroDropPremium';
import {
  PERK_FREE_TO_LIST,
  PERK_GUARANTEE,
  PERK_REWARDS,
  PERK_SHIPPING,
  PERK_TRUSTED,
  perksToShow,
} from '../../util/capeswapPerks';
import { QUALIFYING_SALE_MIN_CENTS } from '../../util/capeswapSellerStats';
import { usePremiumSettings } from '../../util/capeswapRewards';
import configCapeSwapShipping from '../../config/configCapeSwapShipping';

import { Page, LayoutSingleColumn, NamedLink, PolicyPageLink } from '../../components';
import PerkIcon from '../../components/PerkIcon/PerkIcon';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './WhyCapeSwapPage.module.css';
import { GuaranteeProofLine } from '../../components/CapeSwapSealed/SealedListingNote';

const { Money } = sdkTypes;

// The links under each perk: the page that tells the rest of it
const PerkLinks = ({ perkId }) => {
  if (perkId === PERK_GUARANTEE) {
    return (
      <>
        <PolicyPageLink page="returns" className={css.textLink}>
          <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.returns" />
        </PolicyPageLink>
        <NamedLink
          name="CustomerServicePage"
          to={{ hash: '#report-problem' }}
          className={css.textLink}
        >
          <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.reportProblem" />
        </NamedLink>
      </>
    );
  }
  if (perkId === PERK_FREE_TO_LIST) {
    return (
      <PolicyPageLink page="fees" className={css.textLink}>
        <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.fees" />
      </PolicyPageLink>
    );
  }
  if (perkId === PERK_REWARDS && isPremiumOn()) {
    return (
      <NamedLink name="PremiumPage" className={css.textLink}>
        <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.premium" />
      </NamedLink>
    );
  }
  if (perkId === PERK_TRUSTED) {
    return (
      <NamedLink name="NewListingPage" className={css.textLink}>
        <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.startSelling" />
      </NamedLink>
    );
  }
  if (perkId === PERK_SHIPPING) {
    return (
      <PolicyPageLink page="shipping" className={css.textLink}>
        <FormattedMessage id="HeroDrop.whyCapeSwapPage.link.shipping" />
      </PolicyPageLink>
    );
  }
  return null;
};

/**
 * CapeSwap: the perks page, at /why-capeswap. The home page's "SEE ALL THE PERKS" button opens it.
 *
 * Each perk from util/capeswapPerks.js with a longer explanation and links to the rules in full
 * (Fees, Shipping rules, Returns and refunds), then the help center.
 *
 * Words: text keys under "HeroDrop.perks." (shared with the home page) and
 * "HeroDrop.whyCapeSwapPage." in src/translations/en.json.
 *
 * @component
 * @returns {JSX.Element}
 */
const WhyCapeSwapPage = () => {
  const intl = useIntl();
  // CapeSwap Rewards (new 12, 12): the rewards perk shows while the Rewards switch is on
  const premiumSettings = usePremiumSettings();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage(
    { id: 'HeroDrop.whyCapeSwapPage.pageTitle' },
    { marketplaceName }
  );
  const description = intl.formatMessage(
    { id: 'HeroDrop.whyCapeSwapPage.pageDescription' },
    { marketplaceName }
  );

  const usd = amount =>
    Number.isFinite(amount) ? formatMoneyShort(intl, new Money(amount * 100, 'USD')) : '';
  const { monthlyCap } = getPremiumRewards();
  const moreValues = {
    [PERK_REWARDS]: { cap: monthlyCap },
    [PERK_SHIPPING]: { limit: usd(configCapeSwapShipping.signatureAndInsuranceOverUSD) },
    [PERK_TRUSTED]: { amount: usd(QUALIFYING_SALE_MIN_CENTS / 100) },
  };

  const perks = perksToShow(premiumSettings);

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <header className={css.header}>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.whyCapeSwapPage.title" />
            </h1>
            <p className={css.lead}>
              <FormattedMessage id="HeroDrop.whyCapeSwapPage.lead" />
            </p>
          </header>

          <ul className={css.perks} role="list">
            {perks.map(perk => {
              const headingId = `perk-${perk.id}`;
              return (
                <li key={perk.id} className={css.perk}>
                  <span className={css.iconCircle} data-perk={perk.id}>
                    <PerkIcon name={perk.id} size={30} />
                  </span>
                  <div className={css.perkBody}>
                    <h2 id={headingId} className={css.perkTitle}>
                      <FormattedMessage id={`HeroDrop.perks.${perk.textKey || perk.id}.title`} />
                    </h2>
                    <p className={css.perkText}>
                      <FormattedMessage
                        id={`HeroDrop.perks.${perk.textKey || perk.id}.text`}
                        values={perk.values}
                      />
                    </p>
                    <p className={css.perkMore}>
                      <FormattedMessage
                        id={`HeroDrop.perks.${perk.textKey || perk.id}.more`}
                        values={{ ...perk.values, ...moreValues[perk.id] }}
                      />
                    </p>
                    {perk.id === 'guarantee' ? (
                      // Sealed item protection (Fix 6): claims need proof
                      <GuaranteeProofLine className={css.perkMore} />
                    ) : null}
                    <div className={css.links}>
                      <PerkLinks perkId={perk.id} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>

          <section className={css.rules} aria-labelledby="why-capeswap-rules">
            <h2 id="why-capeswap-rules" className={css.rulesTitle}>
              <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.title" />
            </h2>
            <p className={css.rulesText}>
              <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.text" />
            </p>
            <ul className={css.rulesLinks} role="list">
              <li>
                <PolicyPageLink page="fees" className={css.pillLink}>
                  <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.fees" />
                </PolicyPageLink>
              </li>
              <li>
                <PolicyPageLink page="shipping" className={css.pillLink}>
                  <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.shipping" />
                </PolicyPageLink>
              </li>
              <li>
                <PolicyPageLink page="returns" className={css.pillLink}>
                  <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.returns" />
                </PolicyPageLink>
              </li>
              <li>
                <NamedLink name="CustomerServicePage" className={css.pillLink}>
                  <FormattedMessage id="HeroDrop.whyCapeSwapPage.rules.help" />
                </NamedLink>
              </li>
            </ul>
          </section>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default WhyCapeSwapPage;
