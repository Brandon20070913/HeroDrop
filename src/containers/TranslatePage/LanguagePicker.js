import React, { useState } from 'react';
import { useSelector } from 'react-redux';
import classNames from 'classnames';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import {
  ENGLISH,
  LANGUAGE_COOKIE,
  LANGUAGE_COOKIE_MAX_AGE,
  offeredLanguages,
} from '../../util/capeswapLanguagesCore';
import { usePickedLanguage } from '../../util/capeswapLanguages';
import { isNew12OnIn } from '../../util/capeswapNew12';

import css from './TranslatePage.module.css';

/**
 * Saves the choice where the server reads it, then draws the page again in that language.
 * English removes the cookie.
 *
 * @param {string} code a language code, or "en"
 */
export const saveLanguageChoice = code => {
  if (typeof document === 'undefined') {
    return;
  }
  const secure = window.location.protocol === 'https:' ? '; Secure' : '';
  document.cookie =
    code === ENGLISH.code
      ? `${LANGUAGE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax${secure}`
      : `${LANGUAGE_COOKIE}=${encodeURIComponent(
          code
        )}; Max-Age=${LANGUAGE_COOKIE_MAX_AGE}; Path=/; SameSite=Lax${secure}`;
};

/**
 * CapeSwap new 12 (1): "Pick a language." on the Translate page.
 *
 * Every language is written in its own language, so a visitor finds theirs. Picking one saves
 * it and loads the page again: the server then draws every page in it. Shows nothing while
 * NEW12_LANGUAGES_ENABLED is off. Arabic is listed only while NEW12_RIGHT_TO_LEFT_ENABLED is on
 * too.
 *
 * @component
 * @param {Object} props
 * @param {Function?} props.onPick for tests: called instead of loading the page again
 * @returns {JSX.Element|null}
 */
const LanguagePicker = props => {
  const { onPick } = props;
  const intl = useIntl();
  const switches = useSelector(state => state?.capeswapNew12?.switches);
  const picked = usePickedLanguage() || ENGLISH.code;
  const [switching, setSwitching] = useState(null);

  const switchesNow = {
    languages: isNew12OnIn(switches, 'languages'),
    rightToLeft: isNew12OnIn(switches, 'rightToLeft'),
  };
  const languages = offeredLanguages(switchesNow);
  if (languages.length === 0) {
    return null;
  }
  const all = [ENGLISH, ...languages];

  const pick = language => {
    if (language.code === picked || switching) {
      return;
    }
    setSwitching(language);
    saveLanguageChoice(language.code);
    if (onPick) {
      onPick(language.code);
    } else {
      window.location.reload();
    }
  };

  return (
    <section className={css.section}>
      <h2 className={css.sectionTitle}>
        <FormattedMessage id="HeroDrop.new12.languages.title" />{' '}
        <span className={css.sectionNote}>
          <FormattedMessage id="HeroDrop.new12.languages.note" />
        </span>
      </h2>
      <ul
        className={css.languages}
        aria-label={intl.formatMessage({ id: 'HeroDrop.new12.languages.listLabel' })}
      >
        {all.map(language => {
          const isPicked = language.code === picked;
          return (
            <li key={language.code}>
              <button
                type="button"
                className={classNames(css.language, { [css.languagePicked]: isPicked })}
                lang={language.intl}
                dir="auto"
                aria-pressed={isPicked}
                disabled={!!switching}
                onClick={() => pick(language)}
              >
                {language.name}
              </button>
            </li>
          );
        })}
      </ul>
      <p className={css.languageStatus} role="status">
        {switching ? (
          <FormattedMessage
            id="HeroDrop.new12.languages.switching"
            values={{ language: switching.name }}
          />
        ) : null}
      </p>
    </section>
  );
};

export default LanguagePicker;
