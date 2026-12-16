/**
 * CapeSwap new 12 (1 and 7): loads a picked language's words, only when someone picked it.
 *
 * Each language is its own download (webpack chunk "lang-<code>"), so English visitors load
 * nothing extra. The server loads the same files before it draws the page, and the browser
 * loads them before it takes the page over, so both show the same words.
 *
 * - stock: Sharetribe's own translation of the template's words (13 languages ship with the
 *   template, in src/translations/<code>.json)
 * - own: CapeSwap's words, translated once in December 2026 (src/translations/new12/<code>.json:
 *   { messages, console }). Rule, offer and Guarantee wording was left out on purpose: it
 *   stays English (the owner's choice, December 14, 2026).
 */
import React, { useMemo } from 'react';
import { useSelector } from 'react-redux';

import { IntlProvider, RawIntlProvider, useIntl } from './reactIntl';
import { languageInfo, isRightToLeft, withOnePeriod } from './capeswapLanguagesCore';

const LOADERS = {
  da: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-da" */ '../translations/da.json'),
      import(/* webpackChunkName: "lang-da" */ '../translations/new12/da.json'),
    ]),
  de: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-de" */ '../translations/de.json'),
      import(/* webpackChunkName: "lang-de" */ '../translations/new12/de.json'),
    ]),
  es: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-es" */ '../translations/es.json'),
      import(/* webpackChunkName: "lang-es" */ '../translations/new12/es.json'),
    ]),
  fi: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-fi" */ '../translations/fi.json'),
      import(/* webpackChunkName: "lang-fi" */ '../translations/new12/fi.json'),
    ]),
  fr: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-fr" */ '../translations/fr.json'),
      import(/* webpackChunkName: "lang-fr" */ '../translations/new12/fr.json'),
    ]),
  it: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-it" */ '../translations/it.json'),
      import(/* webpackChunkName: "lang-it" */ '../translations/new12/it.json'),
    ]),
  nl: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-nl" */ '../translations/nl.json'),
      import(/* webpackChunkName: "lang-nl" */ '../translations/new12/nl.json'),
    ]),
  no: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-no" */ '../translations/no.json'),
      import(/* webpackChunkName: "lang-no" */ '../translations/new12/no.json'),
    ]),
  pl: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-pl" */ '../translations/pl.json'),
      import(/* webpackChunkName: "lang-pl" */ '../translations/new12/pl.json'),
    ]),
  'pt-BR': () =>
    Promise.all([
      import(/* webpackChunkName: "lang-pt-BR" */ '../translations/pt-BR.json'),
      import(/* webpackChunkName: "lang-pt-BR" */ '../translations/new12/pt-BR.json'),
    ]),
  'pt-PT': () =>
    Promise.all([
      import(/* webpackChunkName: "lang-pt-PT" */ '../translations/pt-PT.json'),
      import(/* webpackChunkName: "lang-pt-PT" */ '../translations/new12/pt-PT.json'),
    ]),
  ru: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-ru" */ '../translations/ru.json'),
      import(/* webpackChunkName: "lang-ru" */ '../translations/new12/ru.json'),
    ]),
  sv: () =>
    Promise.all([
      import(/* webpackChunkName: "lang-sv" */ '../translations/sv.json'),
      import(/* webpackChunkName: "lang-sv" */ '../translations/new12/sv.json'),
    ]),
  ar: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-ar" */ '../translations/new12/ar.json'),
    ]),
  hi: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-hi" */ '../translations/new12/hi.json'),
    ]),
  ja: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-ja" */ '../translations/new12/ja.json'),
    ]),
  ko: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-ko" */ '../translations/new12/ko.json'),
    ]),
  tr: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-tr" */ '../translations/new12/tr.json'),
    ]),
  zh: () =>
    Promise.all([
      Promise.resolve({}),
      import(/* webpackChunkName: "lang-zh" */ '../translations/new12/zh.json'),
    ]),
};

const contentOf = mod => (mod && mod.default ? mod.default : mod) || {};

/**
 * @param {string?} code a code from LANGUAGES, or null for English
 * @returns {Promise<Object|null>} { stock, own }, or null for English or when loading failed
 *   (the page then shows English rather than not showing at all)
 */
export const loadLanguageFiles = code => {
  const load = code ? LOADERS[code] : null;
  if (!load) {
    return Promise.resolve(null);
  }
  return load()
    .then(([stock, own]) => ({ stock: contentOf(stock), own: contentOf(own) }))
    .catch(() => null);
};

/**
 * The language the page is drawn in (null for English), as the server put it in the store.
 */
export const languageInState = state => state?.capeswapNew12?.language || null;

/**
 * The code for react-intl's number and date formatting.
 *
 * @param {string?} code
 * @param {string} fallback the site's own locale (English)
 */
export const intlLocaleOf = (code, fallback) => languageInfo(code)?.intl || fallback;

/**
 * The picked language (null for English).
 */
export const usePickedLanguage = () => useSelector(languageInState);

export { isRightToLeft };

const OnePeriodWords = ({ on, children }) => {
  const intl = useIntl();
  const onePeriodIntl = useMemo(() => (on ? withOnePeriod(intl) : null), [on, intl]);
  return onePeriodIntl ? (
    <RawIntlProvider value={onePeriodIntl}>{children}</RawIntlProvider>
  ) : (
    children
  );
};

/**
 * react-intl's IntlProvider for the whole page. With onePeriod (a page in a picked language), a
 * date that ends a sentence shows one period, not two (capeswapLanguagesCore.js
 * valuesForOnePeriod). Without it, exactly IntlProvider.
 *
 * @param {Object} props IntlProvider's props, and onePeriod
 * @param {boolean} [props.onePeriod]
 * @returns {JSX.Element}
 */
export const PageIntlProvider = props => {
  const { onePeriod = false, children, ...intlProps } = props;
  return (
    <IntlProvider {...intlProps}>
      <OnePeriodWords on={onePeriod}>{children}</OnePeriodWords>
    </IntlProvider>
  );
};
