import React, { useEffect, useState } from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { postJson, oneTapErrorId } from '../../../util/capeswapOneTap';
import { useAiFeatures } from '../../../util/capeswapAi';
import { LANGUAGES, visitorLanguage } from '../../../util/capeswapTranslateCore';
import {
  OneTapCard,
  PillButton,
  LinkButton,
  AiLabel,
  StatusLine,
} from '../../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './TranslateListing.module.css';

/**
 * The visitor's language, from the browser (the site has no language switcher). Null on the
 * server and while it is English.
 */
const useVisitorLanguage = () => {
  const [language, setLanguage] = useState(null);
  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const list =
        navigator.languages && navigator.languages.length > 0
          ? navigator.languages
          : [navigator.language];
      setLanguage(visitorLanguage(list));
    }
  }, []);
  return language;
};

/**
 * CapeSwap Translate this listing (AI feature 15): when the visitor's browser is set to
 * another language, a "Translate" button that shows the listing's title, condition line and
 * description in that language, labeled "Translated by AI. Original in English." Names,
 * numbers and @names stay as written. "Show original" hides it again.
 *
 * Switch: AI_TRANSLATE_ENABLED. Off, or with no answer, the listing simply stays in English.
 *
 * @component
 * @param {Object} props
 * @param {Object} props.listing the listing
 * @param {boolean} props.show false on the seller's own listing and on unpublished ones
 */
const TranslateListing = ({ listing, show }) => {
  const features = useAiFeatures();
  const language = useVisitorLanguage();
  const listingId = listing?.id?.uuid;
  const [state, setState] = useState({ status: 'idle' });
  const [open, setOpen] = useState(false);

  // A new listing starts again
  useEffect(() => {
    setState({ status: 'idle' });
    setOpen(false);
  }, [listingId]);

  if (!show || !features.translate || !language || !listingId) {
    return null;
  }
  const names = LANGUAGES[language];

  const translate = () => {
    setOpen(true);
    if (state.status === 'done') {
      return;
    }
    setState({ status: 'working' });
    postJson('/api/ai/translate', { listingId, language }).then(data => {
      if (data && data.ok) {
        setState({ status: 'done', translation: data });
      } else {
        setState({ status: 'error', error: data?.error });
      }
    });
  };

  if (!open || state.status === 'idle') {
    return (
      <div className={css.root}>
        <PillButton variant="quiet" small onClick={translate} lang={language}>
          <FormattedMessage
            id="HeroDrop.translateListing.button"
            values={{ language: names.own }}
          />
        </PillButton>
      </div>
    );
  }
  if (state.status === 'working') {
    return (
      <div className={css.root}>
        <StatusLine>
          <FormattedMessage id="HeroDrop.translateListing.working" />
        </StatusLine>
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className={css.root}>
        <StatusLine error>
          <FormattedMessage id={oneTapErrorId(state.error)} />
        </StatusLine>
      </div>
    );
  }

  const { title, description, conditionLine } = state.translation;
  const nothing = !title && !description && !conditionLine;
  return (
    <OneTapCard tone="cream" className={css.card}>
      <p className={css.label}>
        <AiLabel>
          <FormattedMessage id="HeroDrop.translateListing.label" />
        </AiLabel>
      </p>
      {nothing ? (
        <p className={css.text}>
          <FormattedMessage id="HeroDrop.translateListing.nothing" />
        </p>
      ) : (
        <div lang={language} dir="auto" className={css.translation}>
          {title ? <h2 className={css.title}>{title}</h2> : null}
          {conditionLine ? <p className={css.condition}>{conditionLine}</p> : null}
          {description ? <p className={css.text}>{description}</p> : null}
        </div>
      )}
      <LinkButton onClick={() => setOpen(false)}>
        <FormattedMessage id="HeroDrop.translateListing.showOriginal" />
      </LinkButton>
    </OneTapCard>
  );
};

export default TranslateListing;
