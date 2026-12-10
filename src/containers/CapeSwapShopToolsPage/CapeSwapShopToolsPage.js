import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { useMounted } from '../../util/capeswapSafety';
import { showCreateListingLinkForUser } from '../../util/userHelpers';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { LayoutSingleColumn, Page, UserNav } from '../../components';
import BundlePanel from '../../components/CapeSwapDeals/BundlePanel';
import InvitePanel from '../../components/CapeSwapDeals/InvitePanel';
import SalesPanel from '../../components/CapeSwapDeals/SalesPanel';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';

import css from './CapeSwapShopToolsPage.module.css';

/**
 * CapeSwap Shop tools (22 features, Batch 3): one page for a seller's growth tools. Each
 * part shows only while its own feature is switched on:
 *   - Invite a seller (29)
 *   - Sales and codes (14)
 *   - Bundle and save (7)
 *
 * The page is for signed-in members. What it shows about the member is drawn after the page
 * has loaded in the browser, because the server draws pages signed out.
 *
 * @component
 * @returns {JSX.Element}
 */
export const CapeSwapShopToolsPage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const mounted = useMounted();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  const currentUser = useSelector(state => state.user?.currentUser);
  const invitesOn = useFeature22('sellerInvites');
  const shopSalesOn = useFeature22('shopSales');
  const bundlesOn = useFeature22('bundles');
  const anyOn = invitesOn || shopSalesOn || bundlesOn;
  const title = intl.formatMessage({ id: 'HeroDrop.shopTools.title' });
  const showManageListingsLink = showCreateListingLinkForUser(config, currentUser);
  const ready = mounted && !!currentUser?.id;

  return (
    <Page title={title} scrollingDisabled={scrollingDisabled} noIndex>
      <LayoutSingleColumn
        topbar={
          <>
            <TopbarContainer />
            <UserNav
              currentPage="CapeSwapShopToolsPage"
              showManageListingsLink={showManageListingsLink}
            />
          </>
        }
        footer={<FooterContainer />}
      >
        <div className={css.content}>
          <header className={css.header}>
            <h1 className={css.title}>{title}</h1>
            <p className={css.intro}>
              <FormattedMessage
                id={anyOn ? 'HeroDrop.shopTools.intro' : 'HeroDrop.shopTools.nothingYet'}
              />
            </p>
          </header>
          {ready && shopSalesOn ? <SalesPanel /> : null}
          {ready && bundlesOn ? <BundlePanel /> : null}
          {ready && invitesOn ? <InvitePanel /> : null}
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default CapeSwapShopToolsPage;
