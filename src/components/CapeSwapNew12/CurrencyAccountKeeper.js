import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { useDisplayCurrency } from '../../context/displayCurrencyContext';
import { getBaseCurrency, readSavedCurrency } from '../../util/displayCurrency';
import { useNew12 } from '../../util/capeswapNew12';
import {
  accountCurrency,
  isCurrencyUnsaved,
  markCurrencyUnsaved,
  saveCurrencyToAccount,
} from '../../util/capeswapCurrencyAccount';

const browserChoice = () => readSavedCurrency() || getBaseCurrency();

/**
 * CapeSwap new 12 (3): keeps a signed-in member's picked currency in their account, and shows
 * prices in it on any device they sign in on (user friction 15). Draws nothing.
 * Switch: NEW12_CURRENCY_EVERY_DEVICE_ENABLED. Off: the choice stays on this browser only.
 *
 * - The visitor picks a currency: it is saved in the account (signed in), or kept for later
 *   (signed out), so signing in brings it to the account.
 * - A member signs in, or opens the site on another device: the account's currency is shown,
 *   unless this browser has a newer choice the account doesn't have yet.
 *
 * @component
 * @returns {null}
 */
const CurrencyAccountKeeper = () => {
  const isOn = useNew12('currencyEveryDevice');
  const { isOn: currencyOn, selected, pickCount = 0, setCurrency } = useDisplayCurrency();
  const currentUser = useSelector(state => state?.user?.currentUser);
  const userId = currentUser?.id?.uuid || null;
  const dispatch = useDispatch();
  const lastPick = useRef(pickCount);
  const active = isOn && currencyOn;

  // The visitor picked a currency here
  useEffect(() => {
    if (pickCount === lastPick.current) {
      return;
    }
    lastPick.current = pickCount;
    if (!active) {
      return;
    }
    markCurrencyUnsaved(true);
    if (userId) {
      dispatch(saveCurrencyToAccount(selected, browserChoice));
    }
  }, [pickCount, active, userId, selected, dispatch]);

  // A member is signed in (on page load, or just now)
  useEffect(() => {
    if (!active || !userId) {
      return;
    }
    const fromAccount = accountCurrency(currentUser);
    if (isCurrencyUnsaved()) {
      const mine = browserChoice();
      if (fromAccount !== mine) {
        dispatch(saveCurrencyToAccount(mine, browserChoice));
      } else {
        markCurrencyUnsaved(false);
      }
    } else if (fromAccount && fromAccount !== browserChoice()) {
      setCurrency(fromAccount, { fromAccount: true });
    } else if (!fromAccount && browserChoice() !== getBaseCurrency()) {
      // Picked on this browser before the account kept currencies
      dispatch(saveCurrencyToAccount(browserChoice(), browserChoice));
    }
    // Only when who is signed in changes: later changes come from the picks above
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, userId]);

  return null;
};

export default CurrencyAccountKeeper;
