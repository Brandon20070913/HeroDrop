import React from 'react';
import loadable from '@loadable/component';

import { useConfiguration } from '../../context/configurationContext';
import { useLaunchBasic } from '../../util/capeswapLaunchBasics';
import configSellerProtectionWording from '../../config/configSellerProtectionWording';
import { orderCompletesSentence } from '../../config/configOrderCompletes';
import {
  hasPlaceholder,
  sellerProtectionPageData,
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
const SellerProtectionPage = props => {
  const { staticContext } = props;
  const config = useConfiguration();
  const isOn = useLaunchBasic('sellerProtection');
  // When an order is complete: the same sentence as the help pages (Build 5 counts from delivery)
  const afterDelivery = useLaunchBasic('payoutAfterDelivery');
  if (!isOn) {
    return <NotFoundPage staticContext={staticContext} />;
  }
  const wording = configSellerProtectionWording;
  return (
    <PageBuilder
      pageAssetsData={sellerProtectionPageData(
        wording,
        config?.marketplaceName,
        orderCompletesSentence(afterDelivery)
      )}
      schemaType="Article"
      currentPage="SellerProtectionPage"
      noIndex={hasPlaceholder(wording.page)}
    />
  );
};

export default SellerProtectionPage;
