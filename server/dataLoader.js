const { URL } = require('node:url');
const log = require('./log');
const { getRootURL } = require('./api-util/rootURL');
const { firstsSwitches } = require('./api-util/capeswapFirsts/switches');
const { feature22Switches, isFeature22On } = require('./api-util/capeswapFeatures22/switches');
const {
  launchBasicSwitches,
  launchBasicSettings,
} = require('./api-util/capeswapLaunchBasics/switches');
const { reliabilitySwitches } = require('./api-util/capeswapSellerReliability/switches');
const { new12Switches } = require('./api-util/capeswapNew12/switches');
const { isLabelsOn } = require('./api-util/capeswapLabels/setup');
const { browserBuyingSwitches } = require('./api-util/capeswapBuying/switches');
const { launchMode } = require('./api-util/capeswapLaunchMode');
const { browserSealedSettings } = require('./api-util/capeswapClaims/switches');
const { browserAntiScamSettings } = require('./api-util/capeswapAntiScam/switches');
const { browserProtectionSettings } = require('./api-util/capeswapProtection/settings');
const aiSettings = require('./api-util/capeswapAi/settings');
const { pickedLanguage } = require('../src/util/capeswapLanguagesCore');
const { copyrightAgentFromEnv } = require('../src/util/capeswapCopyrightAgentCore');
const { withLocalPickup } = require('../src/util/capeswapPickupCore');

const PREVENT_DATA_LOADING_IN_SSR = process.env.PREVENT_DATA_LOADING_IN_SSR === 'true';

const extractHostedConfig = configAssets => {
  const configEntries = Object.entries(configAssets);
  return configEntries.reduce((collectedData, [name, content]) => {
    return { ...collectedData, [name]: content?.data || {} };
  }, {});
};

/**
 * @param {string} requestUrl
 * @param {Object} sdk
 * @param {Object} appInfo
 * @param {Object?} visitor what the request says about the visitor
 * @param {string?} visitor.languageCookie the capeswap_language cookie (new 12, feature 1)
 */
exports.loadData = function(requestUrl, sdk, appInfo, visitor = {}) {
  const {
    matchPathname,
    configureStore,
    routeConfiguration,
    appCdnAssets,
    loadAppConfig,
    fetchAppAssets,
  } = appInfo;
  const { pathname, search } = new URL(`${getRootURL()}${requestUrl}`);

  let translations = {};
  let hostedConfig = {};
  let defaultConfig = null;
  let mergeConfig = null;

  const store = configureStore({ initialState: {}, sdk });
  // CapeSwap 20 Firsts: the on/off answers go to the browser with the page (src/ducks/capeswapFirsts.duck.js)
  store.dispatch({ type: 'app/capeswapFirsts/SET_SWITCHES', payload: firstsSwitches() });
  // CapeSwap 22 features: the same, for their switches (src/ducks/capeswapFeatures22.duck.js)
  store.dispatch({ type: 'app/capeswapFeatures22/SET_SWITCHES', payload: feature22Switches() });
  // CapeSwap launch basics: the same, for their switches (src/ducks/capeswapLaunchBasics.duck.js)
  store.dispatch({ type: 'app/capeswapLaunchBasics/SET_SWITCHES', payload: launchBasicSwitches() });
  store.dispatch({ type: 'app/capeswapLaunchBasics/SET_SETTINGS', payload: launchBasicSettings() });
  // CapeSwap seller reliability: the same (src/ducks/capeswapSellerReliability.duck.js)
  store.dispatch({
    type: 'app/capeswapSellerReliability/SET_SWITCHES',
    payload: reliabilitySwitches(),
  });
  // CapeSwap "the new 12 features": the same (src/ducks/capeswapNew12.duck.js)
  const switchesNew12 = new12Switches();
  store.dispatch({ type: 'app/capeswapNew12/SET_SWITCHES', payload: switchesNew12 });
  // CapeSwap labels: on or off (src/ducks/capeswapLabels.duck.js)
  store.dispatch({ type: 'app/capeswapLabels/SET_ON', payload: isLabelsOn() });
  // CapeSwap best checkout, price check, offers, alerts: one switch per build, each off unless
  // its setting says "true" (src/ducks/capeswapBuying.duck.js)
  // (offers count as off while the launch switch keeps buying closed)
  store.dispatch({ type: 'app/capeswapBuying/SET_SWITCHES', payload: browserBuyingSwitches() });
  // CapeSwap launch switch (LAUNCH_MODE): sellers_only or open, and the day buying opens
  // (src/ducks/capeswapLaunchMode.duck.js)
  store.dispatch({ type: 'app/capeswapLaunchMode/SET', payload: launchMode() });
  // CapeSwap sealed item protection: on or off, and the claims process version
  // (src/ducks/capeswapSealed.duck.js)
  // (with the anti-scam layers' switches, src/config/configAntiScam.js)
  store.dispatch({
    type: 'app/capeswapSealed/SET',
    payload: { ...browserSealedSettings(), antiScam: browserAntiScamSettings() },
  });
  // CapeSwap protection suite: its switches and amounts (src/ducks/capeswapProtection.duck.js)
  store.dispatch({ type: 'app/capeswapProtection/SET', payload: browserProtectionSettings() });
  // CapeSwap Sell page: Snap and list and the eBay import, on or off, the same answers as
  // GET /api/ai/features (src/ducks/capeswapSellTools.duck.js)
  const { snap, import: ebayImport } = aiSettings.featureSwitches();
  store.dispatch({
    type: 'app/capeswapSellTools/SET',
    payload: { snap, import: ebayImport },
  });
  // CapeSwap rights-owner help page: the copyright agent's details from the server's settings
  // (src/ducks/capeswapCopyrightAgent.duck.js). An empty setting hides its line.
  store.dispatch({
    type: 'app/capeswapCopyrightAgent/SET_AGENT',
    payload: copyrightAgentFromEnv(),
  });
  // New 12 (1): the page is drawn in the picked language, when it is on offer
  store.dispatch({
    type: 'app/capeswapNew12/SET_LANGUAGE',
    payload: pickedLanguage(visitor?.languageCookie, switchesNew12),
  });

  if (PREVENT_DATA_LOADING_IN_SSR) {
    // This might help certain temporary scenarios, where DDOS attack adds load to server.
    // Note: This is not a meaningful mitigation against DDOS attacks.
    //       Consider adding some kind of edge protection and rate limiter.
    return Promise.resolve({
      preloadedState: store.getState(),
      translations: {},
      hostedConfig: {},
    });
  }

  const dataLoadingCalls = hostedConfigAsset => {
    // CapeSwap Local pickup (22 features, 9): the switch offers pickup on item listings
    const config = withLocalPickup(
      mergeConfig(hostedConfigAsset, defaultConfig),
      isFeature22On('localPickup')
    );
    const matchedRoutes = matchPathname(pathname, routeConfiguration(config.layout));
    return matchedRoutes.reduce((calls, match) => {
      const { route, params } = match;
      if (typeof route.loadData === 'function' && !route.auth) {
        calls.push(store.dispatch(route.loadData(params, search, config)));
      }
      return calls;
    }, []);
  };

  // Load app-config modules (defaults + merge) in parallel with hosted assets,
  // then make loadData calls. Returning preloaded state and translations.
  // This order supports other asset (in the future) that should be fetched before data calls.
  return Promise.all([
    loadAppConfig().then(modules => {
      defaultConfig = modules.defaultConfig;
      mergeConfig = modules.mergeConfig;
      return modules;
    }),
    store.dispatch(fetchAppAssets(appCdnAssets)),
  ])
    .then(([, fetchedAppAssets]) => {
      const { translations: translationsRaw, ...rest } = fetchedAppAssets || {};

      // We'll handle translations as a separate data.
      // It's given to React Intl instead of pushing to config Context
      translations = translationsRaw?.data || {};

      // Rest of the assets are considered as hosted configs
      // This structure just gives possibilities to add initial config data
      hostedConfig = { ...hostedConfig, ...extractHostedConfig(rest) };
      return Promise.all(dataLoadingCalls(hostedConfig));
    })
    .then(() => {
      return { preloadedState: store.getState(), translations, hostedConfig };
    })
    .catch(e => {
      // Listing entity pages often fail for missing/closed listings; skip Sentry noise.
      const layout = defaultConfig?.layout;
      const matchedRoutes = layout ? matchPathname(pathname, routeConfiguration(layout)) : [];
      const isListingPage = matchedRoutes.some(
        ({ route }) => route.name === 'ListingPage' || route.name === 'ListingPageCanonical'
      );

      log.error(e, 'server-side-data-load-failed', { pathname }, { skipSentry: isListingPage });

      // Call to loadData failed, let client handle the data loading errors.
      // (It might be recoverable error like lost connection.)
      // Return "empty" store.
      return { preloadedState: store.getState(), translations, hostedConfig };
    });
};
