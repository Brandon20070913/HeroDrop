import React, { useEffect, useRef, useState } from 'react';

import { useIntl } from '../../util/reactIntl';
import { useFeature22 } from '../../util/capeswapFeatures22';
import { BANNER_HEIGHT, BANNER_WIDTH, shopLookOf } from '../../util/capeswapShopMakeover';

import css from './CapeSwapShopMakeover.module.css';

/**
 * CapeSwap Shop makeover (22 features, 16): the banner photo at the top of a seller's shop.
 * Nothing shows when the seller has none, or when the photo can't be loaded.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.user the shop's seller
 * @returns {JSX.Element|null}
 */
const ShopBanner = ({ user }) => {
  const intl = useIntl();
  const isOn = useFeature22('shopMakeover');
  const banner = isOn ? shopLookOf(user).banner : null;
  const url = banner?.url || null;
  const [failedUrl, setFailedUrl] = useState(null);
  const imageRef = useRef(null);

  // A photo that failed before the page woke up in the browser gave no sign: look once
  useEffect(() => {
    const image = imageRef.current;
    if (image && image.complete && image.naturalWidth === 0) {
      setFailedUrl(url);
    }
  }, [url]);

  if (!url || failedUrl === url) {
    return null;
  }
  const name = user?.attributes?.profile?.displayName || '';
  return (
    <div className={css.banner}>
      <img
        ref={imageRef}
        className={css.bannerImage}
        src={url}
        srcSet={`${banner.small} 800w, ${url} ${BANNER_WIDTH}w`}
        sizes="(max-width: 1240px) 100vw, 1200px"
        width={BANNER_WIDTH}
        height={BANNER_HEIGHT}
        alt={intl.formatMessage({ id: 'HeroDrop.shop.bannerAlt' }, { name })}
        onError={() => setFailedUrl(url)}
      />
    </div>
  );
};

export default ShopBanner;
