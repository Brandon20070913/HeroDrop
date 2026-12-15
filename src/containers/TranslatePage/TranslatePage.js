import React from 'react';
import { useSelector } from 'react-redux';

import { useConfiguration } from '../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { isScrollingDisabled } from '../../ducks/ui.duck';

import { Page, LayoutSingleColumn, NamedLink } from '../../components';

import TopbarContainer from '../../containers/TopbarContainer/TopbarContainer';
import FooterContainer from '../../containers/FooterContainer/FooterContainer';
import IconGlobe from '../../containers/TopbarContainer/Topbar/IconGlobe';
import { useNew12 } from '../../util/capeswapNew12';

import LanguagePicker from './LanguagePicker';

import css from './TranslatePage.module.css';

/**
 * HeroDrop: the Translate page (herodrop-kit/reference/translate.html, STEPS.md step 12).
 * It tells visitors how to let their own browser translate the site. The site itself is in
 * English only. Every text is in src/translations/en.json under "HeroDrop.translate.".
 */

// The four cards of "Turn on translation". Each has a name, where it applies and two steps.
const BROWSERS = ['chrome', 'safari', 'edge', 'phone'];

// The same tip in twelve languages. The code is the language of the tip's own text,
// so screen readers and browsers read it in that language.
const LANGUAGES = ['es', 'fr', 'de', 'pt', 'it', 'ja', 'ko', 'zh', 'ar', 'hi', 'ru', 'tr'];

// The three cream tiles of "Good to know"
const GOOD_TO_KNOW = ['good1', 'good2', 'good3'];

const capitalize = code => `${code.charAt(0).toUpperCase()}${code.slice(1)}`;

/**
 * The Translate page.
 *
 * @component
 * @returns {JSX.Element} the page with the site's header and footer
 */
const TranslatePage = () => {
  const intl = useIntl();
  const config = useConfiguration();
  const scrollingDisabled = useSelector(state => isScrollingDisabled(state));
  // New 12 (1): with the language list on, the page no longer says the site is English only
  const languagesOn = useNew12('languages');
  const introId = languagesOn ? 'HeroDrop.new12.languages.intro' : 'HeroDrop.translate.intro';
  const tileKeyOf = (tile, part) =>
    languagesOn && tile === 'good1'
      ? `HeroDrop.new12.languages.good1${part}`
      : `HeroDrop.translate.${tile}${part}`;

  const marketplaceName = config.marketplaceName;
  const title = intl.formatMessage({ id: 'HeroDrop.translate.pageTitle' }, { marketplaceName });
  const description = intl.formatMessage({ id: introId });

  return (
    <Page title={title} description={description} scrollingDisabled={scrollingDisabled}>
      <LayoutSingleColumn topbar={<TopbarContainer />} footer={<FooterContainer />}>
        <div className={css.root}>
          <div className={css.titleBlock}>
            <span className={css.eyebrow}>
              <IconGlobe className={css.eyebrowIcon} />
              <FormattedMessage id="HeroDrop.translate.eyebrow" />
            </span>
            <h1 className={css.title}>
              <FormattedMessage id="HeroDrop.translate.title" />
            </h1>
            <p className={css.intro}>
              <FormattedMessage id={introId} />
            </p>
          </div>

          <LanguagePicker />

          <section className={css.section}>
            <h2 className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.translate.browsersTitle" />{' '}
              <span className={css.sectionNote}>
                <FormattedMessage id="HeroDrop.translate.browsersNote" />
              </span>
            </h2>
            <div className={css.browsers}>
              {BROWSERS.map(browser => (
                <div key={browser} className={css.browser}>
                  <div className={css.browserHead}>
                    <h3 className={css.cardTitle}>
                      <FormattedMessage id={`HeroDrop.translate.${browser}Name`} />
                    </h3>
                    <span className={css.browserWhere}>
                      <FormattedMessage id={`HeroDrop.translate.${browser}Where`} />
                    </span>
                  </div>
                  <ol className={css.steps}>
                    <li>
                      <FormattedMessage id={`HeroDrop.translate.${browser}Step1`} />
                    </li>
                    <li>
                      <FormattedMessage id={`HeroDrop.translate.${browser}Step2`} />
                    </li>
                  </ol>
                </div>
              ))}
            </div>
          </section>

          <section className={css.section}>
            <h2 className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.translate.languagesTitle" />{' '}
              <span className={css.sectionNote}>
                <FormattedMessage id="HeroDrop.translate.languagesNote" />
              </span>
            </h2>
            <ul className={css.tips}>
              {LANGUAGES.map(lang => (
                <li key={lang} className={css.tip} lang={lang} dir="auto">
                  <span className={css.tipName}>
                    <FormattedMessage id={`HeroDrop.translate.tip${capitalize(lang)}Name`} />
                  </span>
                  <span className={css.tipText}>
                    <FormattedMessage id={`HeroDrop.translate.tip${capitalize(lang)}Text`} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className={css.section}>
            <h2 className={css.sectionTitle}>
              <FormattedMessage id="HeroDrop.translate.goodTitle" />
            </h2>
            <div className={css.goodTiles}>
              {GOOD_TO_KNOW.map(tile => (
                <div key={tile} className={css.goodTile}>
                  <h3 className={css.cardTitle}>
                    <FormattedMessage id={tileKeyOf(tile, 'Title')} />
                  </h3>
                  <p className={css.goodText}>
                    <FormattedMessage id={tileKeyOf(tile, 'Text')} />
                  </p>
                </div>
              ))}
            </div>
          </section>

          <NamedLink name="LandingPage" className={css.backLink}>
            <FormattedMessage id="HeroDrop.translate.backToShopping" />
          </NamedLink>
        </div>
      </LayoutSingleColumn>
    </Page>
  );
};

export default TranslatePage;
