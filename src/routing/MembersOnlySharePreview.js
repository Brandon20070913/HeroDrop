import React from 'react';
import { useSelector } from 'react-redux';
import { Helmet } from 'react-helmet-async';

import { useConfiguration } from '../context/configurationContext';
import { useIntl } from '../util/reactIntl';
import { openGraphMetaProps, twitterMetaProps } from '../util/seo';
import { buyingOpensInState, isBuyingClosedInState } from '../util/capeswapLaunchMode';
import { homeSharing } from '../util/capeswapSharePreview';

/**
 * CapeSwap link preview: a members-only page (the Sell page, /l/new, and the account pages) comes
 * from the server empty to signed-out visitors and link bots, with no preview tags at all. It
 * gets the home page's preview instead: the LAUNCH_MODE title and description and the CapeSwap
 * logo picture (src/util/capeswapSharePreview.js). The page's own tags replace these once a
 * signed-in member sees the page.
 *
 * @param {Object} props
 * @param {string} props.pathname the page's path, for og:url and twitter:url
 * @returns {JSX.Element}
 */
const MembersOnlySharePreview = props => {
  const { pathname } = props;
  const intl = useIntl();
  const config = useConfiguration();
  const buyingClosed = useSelector(isBuyingClosedInState);
  const buyingOpens = useSelector(buyingOpensInState);

  const marketplaceRootURL = config?.marketplaceRootURL;
  const { title, description, images1200, images600 } = homeSharing(intl, marketplaceRootURL, {
    buyingClosed,
    buyingOpens,
  });
  const url = `${`${marketplaceRootURL || ''}`.replace(/\/+$/, '')}${pathname || '/'}`;
  const tagData = {
    openGraphType: 'website',
    socialSharingTitle: title,
    socialSharingDescription: description,
    url,
    locale: intl.locale,
  };
  const metaTags = [
    ...openGraphMetaProps({
      ...tagData,
      facebookImages: images1200,
      marketplaceName: config?.marketplaceName,
    }),
    ...twitterMetaProps({
      ...tagData,
      twitterImages: images600,
      marketplaceRootURL,
      siteTwitterHandle: config?.siteTwitterHandle,
    }),
  ];

  return (
    <Helmet defer={false}>
      {metaTags.map((metaProps, i) => (
        <meta key={i} {...metaProps} />
      ))}
    </Helmet>
  );
};

export default MembersOnlySharePreview;
