import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import settings from '../config/configDisplayCurrency';
import { fetchExchangeRates } from '../util/api';
import {
  findCurrency,
  formatEstimate,
  getBaseCurrency,
  isDisplayCurrencyOn,
  readSavedCurrency,
  saveCurrency,
  showPendingPrices,
} from '../util/displayCurrency';

// HeroDrop display currency: one place that knows which currency this visitor picked and
// today's exchange rates. The header button, the pop-up and every price estimate read it.
//
// Without a provider around it (some tests, the style guide) the feature is simply off and
// every price shows in the marketplace's own currency.
//
// - selected: the currency the visitor picked.
// - active:   the currency prices are shown in. It is the picked one only while there is an
//             exchange rate for it. Otherwise it is the base currency (US dollars).
// - rates:    today's rates against the base currency, or null.
// - ratesStatus: 'idle' (not asked yet), 'loading', 'ready' or 'failed'.
const noop = () => {};
const DEFAULT_VALUE = {
  isOn: false,
  selected: settings.baseCurrency,
  active: settings.baseCurrency,
  rate: null,
  rates: null,
  ratesDate: null,
  ratesStatus: 'idle',
  setCurrency: noop,
  loadRates: noop,
  pickCount: 0,
};

const DisplayCurrencyContext = createContext(DEFAULT_VALUE);

const isRate = value => typeof value === 'number' && Number.isFinite(value) && value > 0;

/**
 * Wraps the app. The server and the first paint in the browser always use the base currency:
 * the server cannot see what a visitor's device remembers. Right after the page has loaded,
 * the remembered choice is read and the prices switch.
 *
 * @component
 * @param {Object} props
 * @param {ReactNode} props.children
 * @returns {JSX.Element}
 */
export const DisplayCurrencyProvider = props => {
  const { children } = props;
  const isOn = isDisplayCurrencyOn();
  const base = getBaseCurrency();

  const [selected, setSelected] = useState(base);
  const [rates, setRates] = useState(null);
  const [ratesDate, setRatesDate] = useState(null);
  const [ratesStatus, setRatesStatus] = useState('idle');
  // User friction #18: the remembered choice has been read in this browser
  const [savedRead, setSavedRead] = useState(false);
  // CapeSwap new 12 (3): how many times the visitor picked a currency on this page. The keeper
  // that puts the choice in the member's account (CurrencyAccountKeeper) watches it.
  const [pickCount, setPickCount] = useState(0);
  const request = useRef(null);
  const isMounted = useRef(true);

  // Ask this site's own server for today's rates. Asked at most once per page visit, and
  // again only after a failure (the next time the pop-up opens).
  const loadRates = useCallback(() => {
    if (!isOn || request.current) {
      return;
    }
    setRatesStatus('loading');
    request.current = fetchExchangeRates()
      .then(answer => {
        const usable = answer?.base === base && answer?.rates && typeof answer.rates === 'object';
        if (!usable) {
          throw new Error('Unusable exchange rates');
        }
        if (isMounted.current) {
          setRates(answer.rates);
          setRatesDate(typeof answer.date === 'string' ? answer.date : null);
          setRatesStatus('ready');
        }
      })
      .catch(() => {
        request.current = null;
        if (isMounted.current) {
          setRatesStatus('failed');
        }
      });
  }, [isOn, base]);

  // options.fromAccount: the choice comes from the member's account (CurrencyAccountKeeper),
  // not from the visitor picking it here
  const setCurrency = useCallback(
    (code, options) => {
      if (!isOn || !findCurrency(code)) {
        return;
      }
      setSelected(code);
      saveCurrency(code);
      if (!options?.fromAccount) {
        setPickCount(count => count + 1);
      }
      if (code !== base) {
        loadRates();
      }
    },
    [isOn, base, loadRates]
  );

  useEffect(() => {
    isMounted.current = true;
    if (!isOn) {
      return undefined;
    }

    const applySaved = () => {
      const saved = readSavedCurrency() || base;
      setSelected(saved);
      setSavedRead(true);
      if (saved !== base) {
        loadRates();
      }
    };
    applySaved();

    // The visitor picked a currency in another tab of the same browser: follow it here too.
    const onStorage = event => {
      if (event.key === settings.storageKey) {
        applySaved();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      isMounted.current = false;
      window.removeEventListener('storage', onStorage);
    };
  }, [isOn, base, loadRates]);

  // User friction #18: prices drawn in dollars before the page ran were kept invisible (see
  // server/renderer.js). They can be seen once they show in the picked currency, or once it is
  // clear they can't (no rates).
  const pricesSettled =
    !isOn || (savedRead && (selected === base || ['ready', 'failed'].includes(ratesStatus)));
  useEffect(() => {
    if (pricesSettled) {
      showPendingPrices();
    }
  }, [pricesSettled]);

  const value = useMemo(() => {
    if (!isOn) {
      return DEFAULT_VALUE;
    }
    const hasRate = selected !== base && isRate(rates?.[selected]);
    return {
      isOn,
      selected,
      active: hasRate ? selected : base,
      rate: hasRate ? rates[selected] : null,
      rates,
      ratesDate,
      ratesStatus,
      setCurrency,
      loadRates,
      pickCount,
    };
  }, [isOn, base, selected, rates, ratesDate, ratesStatus, setCurrency, loadRates, pickCount]);

  return (
    <DisplayCurrencyContext.Provider value={value}>{children}</DisplayCurrencyContext.Provider>
  );
};

/**
 * What the visitor picked and today's rates. See the list at the top of this file.
 *
 * @returns {Object}
 */
export const useDisplayCurrency = () => useContext(DisplayCurrencyContext);

/**
 * A function that turns a real price into an estimate in the visitor's currency.
 *
 * It gives null while prices show in the base currency (nothing picked, no rates, the feature
 * is off) or when the price is not in the base currency. Show the real price in that case.
 *
 * @param {Object} intl React Intl instance
 * @returns {Function} (price: Money) => string|null, for example "CA$213.90"
 */
export const useEstimateFormatter = intl => {
  const { active, rate } = useDisplayCurrency();
  return useCallback(price => (rate ? formatEstimate(intl, price, active, rate) : null), [
    intl,
    active,
    rate,
  ]);
};
