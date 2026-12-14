import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import configHeroDropPremium from '../../config/configHeroDropPremium';
import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';
import {
  getPremiumManageUrl,
  getPremiumManageUrlFor,
  isPremiumOn,
} from '../../util/heroDropPremium';

import { ExternalLink, LayoutSingleColumn, NamedLink, Page, StickerTag } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import NotFoundPage from '../../containers/NotFoundPage/NotFoundPage';

import CancelByEmail from './CancelByEmail';
import css from './PremiumPage.module.css';

/**
 * HeroDrop Premium: the "thank you" page. Stripe sends a new member here after they paid
 * (the owner types this page's address into each payment link in Stripe).
 *
 * FOR LEGAL REVIEW. Its sentences are the text keys that start with
 * "HeroDrop.premium.welcome." in src/translations/en.json, listed for the owner's lawyer in
 * herodrop-kit/PREMIUM-WORDING.md.
 *
 * The page does not know whether a payment happened: it only says thank you. The owner sees
 * the payment in Stripe and marks the member in Console, which makes the badge show.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.premiumConfig the Premium settings. Defaults to configHeroDropPremium.js
 * @param {Object?} props.staticContext from the server's router, for the "page not found" case
 * @returns {JSX.Element} the page with the site's header and footer
 */
export const PremiumWelcomePageComponent = props => {
  const { premiumConfig = configHeroDropPremium, staticContext } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const isAuthenticated = useSelector(state => state.auth?.isAuthenticated === true);
  const currentUser = useSelector(state => state.user?.currentUser);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!isPremiumOn(premiumConfig)) {
    return <NotFoundPage staticContext={staticContext} />;
  }

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage(
    { id: 'HeroDrop.premium.welcome.schemaTitle' },
    { marketplaceName }
  );
  const manageUrl = mounted
    ? getPremiumManageUrlFor(isAuthenticated ? currentUser : null, premiumConfig)
    : getPremiumManageUrl(premiumConfig);

  return (
    // A page people reach from Stripe only: search engines are asked to leave it out
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.welcomeRoot}>
          <StickerTag size="large" className={css.sticker}>
            <span aria-hidden="true">
              <FormattedMessage id="HeroDrop.premium.badge" />
            </span>
          </StickerTag>
          <h1 className={css.title}>
            <FormattedMessage id="HeroDrop.premium.welcome.title" />
          </h1>
          <p className={css.welcomeText}>
            <FormattedMessage id="HeroDrop.premium.welcome.text" />
          </p>
          <div className={css.welcomeActions}>
            <NamedLink className={css.welcomeButton} name="LandingPage">
              <FormattedMessage id="HeroDrop.premium.welcome.home" />
            </NamedLink>
            <NamedLink className={css.textLink} name="PremiumPage">
              <FormattedMessage id="HeroDrop.premium.welcome.premium" />
            </NamedLink>
          </div>
          {manageUrl ? (
            <p className={css.manage}>
              <ExternalLink className={css.textLink} href={manageUrl}>
                <FormattedMessage id="HeroDrop.premium.page.manage" />
              </ExternalLink>
            </p>
          ) : (
            // User friction #36: no portal link yet, so who to write to
            <p className={css.manage}>
              <CancelByEmail linkClassName={css.textLink} />
            </p>
          )}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

const PremiumWelcomePage = props => <PremiumWelcomePageComponent {...props} />;

export default PremiumWelcomePage;
