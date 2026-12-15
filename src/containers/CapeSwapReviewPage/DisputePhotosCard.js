import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useNew12 } from '../../util/capeswapNew12';
import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import firstsCss from '../../components/CapeSwapFirsts/CapeSwapFirsts.module.css';
import photosCss from '../../components/CapeSwapNew12/DisputePhotos.module.css';
import css from './CapeSwapReviewPage.module.css';

const UUID_IN_TEXT = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ERRORS = ['bad-request', 'not-found', 'setup-needed', 'busy'];
const errorOf = answer => {
  const code = answer?.error;
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  return ERRORS.includes(code) ? code : 'failed';
};

/**
 * CapeSwap admin page: the photos a buyer added to "Report a problem" (new 12, feature 9).
 *
 * The owner pastes an order link (from Console or an email) or its ID and sees the photos. The
 * links work for 5 minutes; look the order up again for new ones. Shows only while the feature
 * is on. The server checks ADMIN_USER_IDS for every request.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const DisputePhotosCard = () => {
  const intl = useIntl();
  const isOn = useNew12('disputePhotos');
  const [value, setValue] = useState('');
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!isOn) {
    return null;
  }

  const lookUp = e => {
    e.preventDefault();
    const match = value
      .trim()
      .slice(0, 300)
      .match(UUID_IN_TEXT);
    if (!match) {
      setView(null);
      setError('bad-request');
      return;
    }
    const transactionId = match[0].toLowerCase();
    setBusy(true);
    firstsFetch(
      `/api/capeswap/dispute-photos?transactionId=${encodeURIComponent(transactionId)}`
    ).then(answer => {
      setBusy(false);
      if (answer?.ok) {
        setView(answer);
        setError(null);
      } else {
        setView(null);
        setError(errorOf(answer));
      }
    });
  };

  const photos = view?.photos || [];

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.new12.disputePhotos.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.new12.disputePhotos.admin.intro' })}
    >
      <form onSubmit={lookUp}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapDisputePhotosLookup">
          <FormattedMessage id="HeroDrop.new12.disputePhotos.admin.fieldLabel" />
        </label>
        <input
          id="capeswapDisputePhotosLookup"
          className={oneTap.textInput}
          value={value}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setValue(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.new12.disputePhotos.admin.placeholder' })}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || value.trim() === ''}>
            <FormattedMessage id="HeroDrop.new12.disputePhotos.admin.lookUp" />
          </PillButton>
        </Actions>
      </form>

      {error ? (
        <StatusLine error>
          <FormattedMessage id={`HeroDrop.new12.disputePhotos.admin.error.${error}`} />
        </StatusLine>
      ) : null}

      {view && photos.length === 0 ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.new12.disputePhotos.admin.none" />
        </StatusLine>
      ) : null}

      {photos.length > 0 ? (
        <ul className={photosCss.grid} data-testid="dispute-photos-admin">
          {photos.map((photo, i) => (
            <li key={photo.url || `photo-${i}`} className={firstsCss.returnFigure}>
              {photo.url ? (
                <a href={photo.url} target="_blank" rel="noopener noreferrer">
                  <img
                    className={firstsCss.returnImage}
                    src={photo.url}
                    alt={intl.formatMessage(
                      { id: 'HeroDrop.new12.disputePhotos.admin.alt' },
                      { number: i + 1 }
                    )}
                  />
                </a>
              ) : (
                <span className={firstsCss.returnImageMissing}>
                  <FormattedMessage id="HeroDrop.new12.disputePhotos.noLink" />
                </span>
              )}
              {photo.addedAt ? (
                <p className={css.meta}>
                  <FormattedMessage
                    id="HeroDrop.new12.disputePhotos.admin.added"
                    values={{
                      date: intl.formatDate(new Date(photo.addedAt), {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      }),
                    }}
                  />
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </OneTapCard>
  );
};

export default DisputePhotosCard;
