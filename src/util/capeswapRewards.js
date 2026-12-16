import { useEffect, useMemo, useState } from 'react';

import configHeroDropPremium from '../config/configHeroDropPremium';
import { firstsFetch } from './capeswapFirsts';
import { useNew12 } from './capeswapNew12';
import { withRewardsSwitch } from './heroDropPremium';
import * as core from './capeswapRewardsCore';

/**
 * CapeSwap "the new 12 features", 12: CapeSwap Rewards, as the website uses it.
 *
 * The rules and the math are in capeswapRewardsCore.js (the server reads it too). Nothing here
 * decides what anyone pays: the checkout only asks the server to use the rewards, and the
 * server works out the amount itself.
 *
 * Rewards has one switch, the new 12 feature "rewards" (config/configNew12.js). The server
 * sends its answer with the page, so the server's drawing and the browser's agree.
 */

/**
 * React hook: the Premium settings with the Rewards switch's answer in them, for the pages that
 * name the rewards perk (getPremiumPerks, isPremiumRewardsOn, getBuyerRewards).
 *
 * @param {Object?} config the Premium settings, configHeroDropPremium.js by default
 * @returns {Object}
 */
export const usePremiumSettings = (config = configHeroDropPremium) => {
  const rewardsOn = useNew12('rewards');
  return useMemo(() => withRewardsSwitch(config, rewardsOn), [config, rewardsOn]);
};

/**
 * React hook: the signed-in member's rewards, asked from the server once the page runs in the
 * browser (never on the server, so the first drawing matches). Nothing is asked while Rewards
 * is off or while `wanted` is false.
 *
 * @param {boolean} wanted a member is signed in and the page wants to show the rewards
 * @returns {Object|null} null while unknown; { balanceCents, earnedThisMonthCents,
 *   monthlyCapCents, currency } once known; { failed: true } when it could not be read
 */
export const useRewardsBalance = wanted => {
  const isOn = useNew12('rewards');
  const ask = isOn && wanted === true;
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    if (!ask) {
      return undefined;
    }
    let live = true;
    firstsFetch('/api/capeswap/rewards').then(got => {
      if (live) {
        setAnswer(got?.ok ? got : { failed: true });
      }
    });
    return () => {
      live = false;
    };
  }, [ask]);

  return ask ? answer : null;
};

/**
 * The rewards an order (or a price preview) uses, in cents.
 *
 * @param {Object?} tx
 * @returns {number}
 */
export const rewardsUsedOnOrder = tx => core.rewardsUsedInCents(tx?.attributes?.lineItems);
