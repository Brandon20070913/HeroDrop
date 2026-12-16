import React, { useEffect, useMemo } from 'react';
import { HelmetProvider } from 'react-helmet-async';
import { BrowserRouter, StaticRouter } from 'react-router-dom';
import { Provider } from 'react-redux';

// Configs and store setup
import appSettings from './config/settings';
import { loadAppConfig } from './config/loadAppConfig';
import configureStore from './store';

// utils
import { RouteConfigurationProvider } from './context/routeConfigurationContext';
import { ConfigurationProvider } from './context/configurationContext';
import { DisplayCurrencyProvider } from './context/displayCurrencyContext';
import { parse } from './util/urlHelpers';
import { difference, isEmpty } from './util/common';
import { IntlProvider } from './util/reactIntl';
import {
  clearReferralDataIfExpired,
  filterValidReferralData,
  storeReferralData,
} from './util/webStorageHelpers';
import { getCustomCSSPropertiesAsInlineStyle, includeCSSProperties } from './util/style';
import { IncludeScripts } from './util/includeScripts';

import { MaintenanceMode } from './components';
import GuestCartKeeper from './components/GuestCartKeeper/GuestCartKeeper';
import PendingHeartKeeper from './components/FavoriteButton/PendingHeartKeeper';
import InviteKeeper from './components/CapeSwapDeals/InviteKeeper';
import CurrencyAccountKeeper from './components/CapeSwapNew12/CurrencyAccountKeeper';
import { isFeature22OnInState } from './util/capeswapFeatures22';
import { withLocalPickup } from './util/capeswapPickup';
import { withTranslatedListingNames } from './util/capeswapListingNames';
import { directionOfLocale, languageMessages } from './util/capeswapLanguagesCore';
import {
  intlLocaleOf,
  languageInState,
  loadLanguageFiles,
  PageIntlProvider,
} from './util/capeswapLanguages';

// routing
import routeConfiguration from './routing/routeConfiguration';
import Routes from './routing/Routes';

// Sharetribe Web Template uses English translations as default translations.
import defaultMessages from './translations/en.json';

// If you want to change the language of default (fallback) translations,
// change the imports to match the wanted locale:
//
//   1) Change the language in Console (/general/localization) and the fallback in configDefault.js
//   2) Use the `messagesInLocale` import to add the correct translation file.
//   3) (optionally) To support older browsers you need add the intl-relativetimeformat npm packages
//      and take it into use in `util/polyfills.js`

// Note that there is also translations in './translations/countryCodes.js' file
// This file contains ISO 3166-1 alpha-2 country codes, country names and their translations in our default languages
// This used to collect billing address in StripePaymentAddress on CheckoutPage

// Step 2:
// The "./translations/en.json" has generic English translations
// that should work as a default translation if some translation keys are missing
// from the hosted translation.json (which can be edited in Console).
//
// If you are using a non-english locale, point `messagesInLocale` to correct <lang>.json file.
// That way the priority order would be:
//   1. hosted translation.json
//   2. <lang>.json
//   3. en.json
//
// I.e. remove "const messagesInLocale" and add import for the correct locale:
// import messagesInLocale from './translations/fr.json';
const messagesInLocale = {};

// If translation key is missing from `messagesInLocale` (e.g. fr.json),
// corresponding key will be added to messages from `defaultMessages` (en.json)
// to prevent missing translation key errors.
const addMissingTranslations = (sourceLangTranslations, targetLangTranslations) => {
  const sourceKeys = Object.keys(sourceLangTranslations);
  const targetKeys = Object.keys(targetLangTranslations);

  // if there's no translations defined for target language, return source translations
  if (targetKeys.length === 0) {
    return sourceLangTranslations;
  }
  const missingKeys = difference(sourceKeys, targetKeys);

  const addMissingTranslation = (translations, missingKey) => ({
    ...translations,
    [missingKey]: sourceLangTranslations[missingKey],
  });

  return missingKeys.reduce(addMissingTranslation, targetLangTranslations);
};

// Get default messages for a given locale.
//
// Note: Locale should not affect the tests. We ensure this by providing
//       messages with the key as the value of each message and discard the value.
//       { 'My.translationKey1': 'My.translationKey1', 'My.translationKey2': 'My.translationKey2' }
const isTestEnv = process.env.NODE_ENV === 'test';
const localeMessages = isTestEnv
  ? Object.fromEntries(Object.entries(defaultMessages).map(([key]) => [key, key]))
  : addMissingTranslations(defaultMessages, messagesInLocale);

// CapeSwap new 12 (1): the locale and words for react-intl. With a picked language whose words
// loaded, the page is in that language (src/util/capeswapLanguagesCore.js says which words win);
// otherwise exactly as before: English with the Console texts on top.
// New 12 (7): on a right-to-left page, lines that stay in English read left to right. On a page in
// a picked language, a date that ends a sentence shows one period (onePeriod).
const intlSetup = (appConfig, hostedTranslations, language, languageFiles) => {
  if (!(language && languageFiles)) {
    return {
      locale: appConfig.localization.locale,
      messages: { ...localeMessages, ...hostedTranslations },
    };
  }
  const locale = intlLocaleOf(language, appConfig.localization.locale);
  return {
    locale,
    messages: languageMessages(localeMessages, hostedTranslations, languageFiles, {
      rightToLeft: directionOfLocale(locale) === 'rtl',
    }),
    onePeriod: true,
  };
};

const Configurations = props => {
  const { appConfig, children } = props;
  const routeConfig = routeConfiguration(appConfig.layout, appConfig?.accessControl);

  return (
    <ConfigurationProvider value={appConfig}>
      <RouteConfigurationProvider value={routeConfig}>{children}</RouteConfigurationProvider>
    </ConfigurationProvider>
  );
};

const MaintenanceModeError = props => {
  const { locale, messages, helmetContext } = props;
  return (
    <IntlProvider locale={locale} messages={messages} textComponent="span">
      <HelmetProvider context={helmetContext}>
        <MaintenanceMode />
      </HelmetProvider>
    </IntlProvider>
  );
};

// This displays a warning if environment variable key contains a string "SECRET"
const EnvironmentVariableWarning = props => {
  const suspiciousEnvKey = props.suspiciousEnvKey;
  // https://github.com/sharetribe/flex-integration-api-examples#warning-usage-with-your-web-app--website
  const containsINTEG = str => str.toUpperCase().includes('INTEG');
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
      }}
    >
      <div style={{ width: '600px' }}>
        <p>
          Are you sure you want to reveal to the public web an environment variable called:{' '}
          <b>{suspiciousEnvKey}</b>
        </p>
        <p>
          All the environment variables that start with <i>REACT_APP_</i> prefix will be part of the
          published React app that's running on a browser. Those variables are, therefore, visible
          to anyone on the web. Secrets should only be used on a secure environment like the server.
        </p>
        {containsINTEG(suspiciousEnvKey) ? (
          <p>
            {'Note: '}
            <span style={{ color: 'red' }}>
              Do not use Integration API directly from the web app.
            </span>
          </p>
        ) : null}
      </div>
    </div>
  );
};

/**
 * Client App
 * @param {Object} props
 * @param {Object} props.store
 * @param {Object} props.hostedTranslations
 * @param {Object} props.appConfig merged hosted + built-in config
 * @returns {JSX.Element}
 */
export const ClientApp = props => {
  const { store, hostedTranslations = {}, appConfig, languageFiles = null } = props;
  const language = languageInState(store.getState());
  const intlProps = useMemo(
    () => intlSetup(appConfig, hostedTranslations, language, languageFiles),
    [appConfig, hostedTranslations, language, languageFiles]
  );

  useEffect(() => {
    // Clear referral data from session storage the expiration time has passed
    clearReferralDataIfExpired();

    // If URL contains new referral data, store it
    const urlReferralParams = parse(window?.location?.search);
    const { userTypes = [] } = appConfig.user;
    const isAuthenticated = store.getState()?.auth?.isAuthenticated;

    // Check if URL contains valid referral params.
    const validReferralParams = filterValidReferralData(urlReferralParams, userTypes);
    // Don't store referral data if the user is authenticated - meaning they have already completed
    // signup and have been redirected back here
    if (!isAuthenticated && !isEmpty(validReferralParams)) {
      storeReferralData(validReferralParams);
    }
  }, []);

  // Show warning on the localhost:3000, if the environment variable key contains "SECRET"
  if (appSettings.dev) {
    const envVars = process.env || {};
    const envVarKeys = Object.keys(envVars);
    const containsSECRET = str => str.toUpperCase().includes('SECRET');
    const suspiciousSECRETKey = envVarKeys.find(
      key => key.startsWith('REACT_APP_') && containsSECRET(key)
    );

    if (suspiciousSECRETKey) {
      return <EnvironmentVariableWarning suspiciousEnvKey={suspiciousSECRETKey} />;
    }
  }

  // Show MaintenanceMode if the mandatory configurations are not available
  if (!appConfig.hasMandatoryConfigurations) {
    return (
      <MaintenanceModeError
        locale={appConfig.localization.locale}
        messages={{ ...localeMessages, ...hostedTranslations }}
      />
    );
  }

  // Marketplace color and the color for <PrimaryButton> come from configs
  // If set, we need to create CSS Property and set it to DOM (documentElement is selected here)
  // This provides marketplace color for everything under <html> tag (including modals/portals)
  // Note: This is also set on Page component to provide server-side rendering.
  // CapeSwap: the server's page already carries the same colours on <html> (see renderApp below),
  // so on a server-drawn page this changes nothing. It still does the work when the page was not
  // drawn by the server (yarn run dev).
  const elem = window.document.documentElement;
  includeCSSProperties(appConfig.branding, elem);

  // This gives good input for debugging issues on live environments, but with test it's not needed.
  const logLoadDataCalls = appSettings?.env !== 'test';

  return (
    <Configurations appConfig={appConfig}>
      <PageIntlProvider
        locale={intlProps.locale}
        messages={intlProps.messages}
        onePeriod={intlProps.onePeriod}
        textComponent="span"
      >
        <Provider store={store}>
          <HelmetProvider>
            <IncludeScripts config={appConfig} initialPathname={window.location.pathname} />
            {/* HeroDrop: the visitor's display currency, for price estimates only */}
            <DisplayCurrencyProvider>
              <BrowserRouter>
                <Routes logLoadDataCalls={logLoadDataCalls} />
              </BrowserRouter>
              {/* HeroDrop: keeps a signed-out visitor's cart and moves it to their account */}
              <GuestCartKeeper />
              {/* User friction #21: saves a heart tapped before signing in */}
              <PendingHeartKeeper />
              {/* CapeSwap Seller invite reward (22 features, 29): remembers an invite link */}
              <InviteKeeper />
              {/* CapeSwap new 12 (3): the picked currency follows a member to other devices */}
              <CurrencyAccountKeeper />
            </DisplayCurrencyProvider>
          </HelmetProvider>
        </Provider>
      </PageIntlProvider>
    </Configurations>
  );
};

/**
 * Server App
 * @param {Object} props
 * @param {string} props.url
 * @param {Object} props.context
 * @param {Object} props.helmetContext
 * @param {Object} props.store
 * @param {Object} props.hostedTranslations
 * @param {Object} props.appConfig merged hosted + built-in config
 * @returns {JSX.Element}
 */
export const ServerApp = props => {
  const {
    url,
    context,
    helmetContext,
    store,
    hostedTranslations = {},
    appConfig,
    languageFiles = null,
  } = props;
  HelmetProvider.canUseDOM = false;
  const intlProps = intlSetup(
    appConfig,
    hostedTranslations,
    languageInState(store.getState()),
    languageFiles
  );

  // Show MaintenanceMode if the mandatory configurations are not available
  if (!appConfig.hasMandatoryConfigurations) {
    return (
      <MaintenanceModeError
        locale={appConfig.localization.locale}
        messages={{ ...localeMessages, ...hostedTranslations }}
        helmetContext={helmetContext}
      />
    );
  }
  const initialPathname = new URL(url, 'http://example.com')?.pathname;

  return (
    <Configurations appConfig={appConfig}>
      <PageIntlProvider
        locale={intlProps.locale}
        messages={intlProps.messages}
        onePeriod={intlProps.onePeriod}
        textComponent="span"
      >
        <Provider store={store}>
          <HelmetProvider context={helmetContext}>
            <IncludeScripts config={appConfig} initialPathname={initialPathname} />
            <DisplayCurrencyProvider>
              <StaticRouter location={url} context={context}>
                <Routes />
              </StaticRouter>
            </DisplayCurrencyProvider>
          </HelmetProvider>
        </Provider>
      </PageIntlProvider>
    </Configurations>
  );
};

/**
 * Render the given route.
 *
 * @param {String} url Path to render
 * @param {Object} serverContext Server rendering context from react-router
 *
 * @returns {Object} Object with keys:
 *  - {String} body: Rendered application body of the given route
 *  - {Object} head: Application head metadata from react-helmet
 *  - {String} htmlStyle: the brand colours as text for the style attribute of <html>
 */
export const renderApp = (
  url,
  serverContext,
  preloadedState,
  hostedTranslations,
  hostedConfig,
  collectChunks
) => {
  // Don't pass an SDK instance since we're only rendering the
  // component tree with the preloaded store state and components
  // shouldn't do any SDK calls in the (server) rendering lifecycle.
  const store = configureStore({ initialState: preloadedState });

  const helmetContext = {};

  // Load defaults + mergeConfig (same async chunk as CSR), then collectChunks so
  // the appConfig chunk is included in the SSR HTML script tags.
  // New 12 (1): the picked language's words load with the config (nothing for English)
  return Promise.all([loadAppConfig(), loadLanguageFiles(languageInState(store.getState()))]).then(
    ([{ defaultConfig, mergeConfig }, languageFiles]) => {
      // CapeSwap Local pickup (22 features, 9): the switch offers pickup on item listings
      // New 12 (1): Console's category and listing-field names in the picked language
      const appConfig = withTranslatedListingNames(
        withLocalPickup(
          mergeConfig(hostedConfig, defaultConfig),
          isFeature22OnInState(store.getState(), 'localPickup')
        ),
        languageFiles
      );
      // When rendering the app on server, we wrap the app with webExtractor.collectChunks
      // This is needed to figure out correct chunks/scripts to be included to server-rendered page.
      // https://loadable-components.com/docs/server-side-rendering/#3-setup-chunkextractor-server-side
      const WithChunks = collectChunks(
        <ServerApp
          url={url}
          context={serverContext}
          helmetContext={helmetContext}
          store={store}
          hostedTranslations={hostedTranslations}
          appConfig={appConfig}
          languageFiles={languageFiles}
        />
      );

      // Let's keep react-dom/server out of the main code-chunk.
      return import('react-dom/server').then(mod => {
        const { default: ReactDOMServer } = mod;
        const body = ReactDOMServer.renderToString(WithChunks);
        const { helmet: head } = helmetContext;
        // CapeSwap: the brand colours for the <html> tag of the page the server sends. The browser
        // puts them there too (ClientApp above), but only once its script runs. Until then the
        // names that follow the brand colour on :root (--hd-red and others) held the template's
        // purple, so the header's Sell button and "Deals" were purple for the first moment.
        const htmlStyle = getCustomCSSPropertiesAsInlineStyle(appConfig.branding);
        return { head, body, htmlStyle };
      });
    }
  );
};
