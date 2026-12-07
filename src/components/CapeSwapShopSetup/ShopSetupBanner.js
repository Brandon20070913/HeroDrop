import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useAiFeatures } from '../../util/capeswapAi';
import { needsShopSetup, skipShopSetup, FROM_NEW_LISTING } from '../../util/capeswapShop';
import NamedLink from '../NamedLink/NamedLink';
import {
  OneTapCard,
  PillButton,
  Actions,
  styles as oneTap,
} from '../CapeSwapOneTap/CapeSwapOneTap';

import css from './ShopSetupBanner.module.css';

/**
 * CapeSwap feature 17: "Set up your shop in 1 minute", before a new seller's first listing.
 * Skippable: Skip for now hides it for good. Shows only while AI_SHOP_SETUP_ENABLED is on.
 */
const ShopSetupBanner = () => {
  const dispatch = useDispatch();
  const aiFeatures = useAiFeatures();
  const currentUser = useSelector(state => state.user?.currentUser);
  const [hidden, setHidden] = useState(false);

  if (!aiFeatures.shopSetup || hidden || !needsShopSetup(currentUser)) {
    return null;
  }
  const skip = () => {
    setHidden(true);
    dispatch(skipShopSetup()).catch(() => null);
  };
  return (
    <OneTapCard tone="cream" className={css.root}>
      <p className={oneTap.cardTitle}>
        <FormattedMessage id="HeroDrop.shopSetup.banner.title" />
      </p>
      <p className={oneTap.cardIntro}>
        <FormattedMessage id="HeroDrop.shopSetup.banner.intro" />
      </p>
      <Actions>
        <NamedLink
          name="CapeSwapShopSetupPage"
          to={{ search: `?from=${FROM_NEW_LISTING}` }}
          className={classNames(oneTap.pill, oneTap.primary)}
        >
          <FormattedMessage id="HeroDrop.shopSetup.banner.start" />
        </NamedLink>
        <PillButton type="button" variant="secondary" onClick={skip}>
          <FormattedMessage id="HeroDrop.shopSetup.banner.skip" />
        </PillButton>
      </Actions>
    </OneTapCard>
  );
};

export default ShopSetupBanner;
