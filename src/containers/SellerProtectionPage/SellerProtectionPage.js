import React from 'react';
import loadable from '@loadable/component';

import { useConfiguration } from '../../context/configurationContext';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import { useReliability } from '../../util/capeswapSellerReliability';
import configSellerReliability from '../../config/configSellerReliability';
import configSellerProtectionWording from '../../config/configSellerProtectionWording';
import { useSelector } from 'react-redux';
import { antiScamOf, sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { protectionOf } from '../../ducks/capeswapProtection.duck';
import { sellerProtectionChanges } from '../../config/configAntiScamWording';
import { sellerProtectionDraft } from '../../config/configProtectionSuiteWording';
import { orderCompletesSentence } from '../../config/configOrderCompletes';
import {
  hasPlaceholder,
  sellerProtectionPageData,
  withArticlePart,
  withPageChanges,
} from '../../util/capeswapSellerProtectionCore';

import NotFoundPage from '../NotFoundPage/NotFoundPage';

const PageBuilder = loadable(() =>
  import(/* webpackChunkName: "PageBuilder" */ '../PageBuilder/PageBuilder')
);

/**
 * CapeSwap launch basics, Build 4: the Seller Protection page, at /seller-protection. It looks
 * like the rules pages written in Console (Fees, Shipping rules, Returns and refunds), but its
 * words are in config/configSellerProtectionWording.js.
 *
 * "Not found" while Build 4 is off. While any of its words is still a placeholder, it tells
 * search engines not to list it.
 *
 * @component
 * @param {Object} props
 * @param {Object?} props.staticContext from the router, for the "not found" status
 * @returns {JSX.Element}
 */
const withLatePart = (data, lateOn) =>
  lateOn
    ? withArticlePart(
        data,
        configSellerReliability.wording?.lateShipping?.sellerProtection,
        'late-shipping'
      )
    : data;

const SellerProtectionPage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const isOn = useLaunchBasic('sellerProtection');
  // When an order is complete: the same sentence as the help pages (Build 5 counts from delivery)
  const afterDelivery = useLaunchBasic('payoutAfterDelivery');
  // Seller reliability, Build 1: the DRAFT "Late shipping" part, only while Build 1 is on
  const lateOn = useReliability('lateShipping');
  // Sealed item protection: the page with the new rules while it is on
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2: the $150 rules, original claim photos and chargebacks
  const antiSwapOn = sealedSettings.antiSwap === true;
  // Anti-scam layers: their parts while each is on (TODO: Brandon + lawyer review before prod)
  const antiScamChanges = sellerProtectionChanges(useSelector(antiScamOf));
  // Protection suite: DRAFT — CHECK WITH LAWYER, only while PROTECT_DRAFT_WORDING is on
  const suiteDraft = sellerProtectionDraft(useSelector(protectionOf));
  if (!isOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }
  const wording = configSellerProtectionWording.wordingFor(sealedOn, antiSwapOn);
  const pageData = withLatePart(
    sellerProtectionPageData(
      wording,
      config?.marketplaceName,
      orderCompletesSentence(afterDelivery)
    ),
    lateOn
  );
  // (withPageChanges gives the same page back when there is nothing to change)
  const shownPage = withPageChanges(withPageChanges(pageData, antiScamChanges), suiteDraft);
  return (
    <PageBuilder
      pageAssetsData={shownPage}
      schemaType="Article"
      currentPage="SellerProtectionPage"
      noIndex={hasPlaceholder(wording.page) || !!antiScamChanges || !!suiteDraft}
    />
  );
};

export default SellerProtectionPage;
