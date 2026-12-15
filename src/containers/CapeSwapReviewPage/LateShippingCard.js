import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useReliability } from '../../util/capeswapSellerReliability';
import { NamedLink } from '../../components';

import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

const ERRORS = ['bad-request', 'not-found', 'setup-needed', 'conflict'];
const errorOf = answer => (ERRORS.includes(answer?.error) ? answer.error : 'failed');

const dayText = (intl, day) => {
  const [y, m, d] = `${day || ''}`.split('-').map(Number);
  return y
    ? intl.formatDate(new Date(Date.UTC(y, m - 1, d)), {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : '';
};

/**
 * CapeSwap admin page: late shipping (seller reliability, Build 1).
 *
 * The owner pastes an order or shop link (or its ID) and sees the seller's late orders, their
 * count and their pause. One tap takes a late mark away (a mistake or a real emergency) or puts
 * it back; a cancelled order can be marked "the seller asked to cancel", which makes it count
 * late; and a pause can be lifted. The seller is counted again right after each change.
 *
 * Shows only while Build 1 is switched on. The server checks ADMIN_USER_IDS for every request.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const LateShippingCard = () => {
  const intl = useIntl();
  const isOn = useReliability('lateShipping');
  const [value, setValue] = useState('');
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  if (!isOn) {
    return null;
  }

  const answered = (answer, doneText = null) => {
    setBusy(false);
    if (answer?.ok && answer.seller) {
      setView(answer);
      setError(null);
      setDone(doneText);
    } else {
      setError(errorOf(answer));
      setDone(null);
    }
  };

  const lookUp = e => {
    e.preventDefault();
    setBusy(true);
    const q = encodeURIComponent(value.trim().slice(0, 300));
    firstsFetch(`/api/capeswap/admin/late-shipping?q=${q}`).then(answer => answered(answer));
  };

  const changeOrder = (transactionId, action) => {
    setBusy(true);
    firstsFetch('/api/capeswap/admin/late-shipping/order', { transactionId, action }).then(answer =>
      answered(answer, `HeroDrop.reliability.admin.done.${action}`)
    );
  };

  const lift = sellerId => {
    setBusy(true);
    firstsFetch('/api/capeswap/admin/late-shipping/lift', { sellerId }).then(answer =>
      answered(answer, 'HeroDrop.reliability.admin.done.lift')
    );
  };

  const seller = view?.seller;
  const pause = seller?.pause;

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.reliability.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.reliability.admin.intro' })}
    >
      <form onSubmit={lookUp}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapLateLookup">
          <FormattedMessage id="HeroDrop.reliability.admin.fieldLabel" />
        </label>
        <input
          id="capeswapLateLookup"
          className={oneTap.textInput}
          value={value}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setValue(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.reliability.admin.placeholder' })}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || value.trim() === ''}>
            <FormattedMessage id="HeroDrop.reliability.admin.lookUp" />
          </PillButton>
        </Actions>
      </form>

      {error ? (
        <StatusLine error>
          <FormattedMessage id={`HeroDrop.reliability.admin.error.${error}`} />
        </StatusLine>
      ) : done ? (
        <StatusLine>
          <FormattedMessage id={done} />
        </StatusLine>
      ) : null}

      {seller ? (
        <div data-testid="late-shipping-seller">
          <p className={css.meta}>
            <NamedLink className={css.listingTitle} name="ProfilePage" params={{ id: seller.id }}>
              {seller.name || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' })}
            </NamedLink>{' '}
            <FormattedMessage
              id="HeroDrop.reliability.admin.count"
              values={{ count: seller.late90, days: seller.rules?.windowDays }}
            />
          </p>
          {pause ? (
            <>
              <StatusLine error>
                {pause.level === 'ended' ? (
                  <FormattedMessage id="HeroDrop.reliability.admin.ended" />
                ) : (
                  <FormattedMessage
                    id="HeroDrop.reliability.admin.paused"
                    values={{ date: dayText(intl, `${pause.until}`.slice(0, 10)) }}
                  />
                )}
              </StatusLine>
              <Actions>
                <PillButton
                  variant="secondary"
                  small
                  disabled={busy}
                  onClick={() => lift(seller.id)}
                >
                  <FormattedMessage id="HeroDrop.reliability.admin.lift" />
                </PillButton>
              </Actions>
            </>
          ) : null}

          {view.late?.length > 0 ? (
            <ul
              className={css.founders}
              aria-label={intl.formatMessage({ id: 'HeroDrop.reliability.admin.lateList' })}
            >
              {view.late.map(o => (
                <li key={o.id} className={css.founder}>
                  <span>
                    <strong>{o.number}</strong>{' '}
                    <FormattedMessage
                      id={`HeroDrop.reliability.admin.reason.${o.reason}`}
                      values={{ date: dayText(intl, o.shipBy) }}
                    />
                    {o.removed ? (
                      <>
                        {' '}
                        <FormattedMessage id="HeroDrop.reliability.admin.removedNote" />
                      </>
                    ) : !o.counted ? (
                      <>
                        {' '}
                        <FormattedMessage id="HeroDrop.reliability.admin.oldNote" />
                      </>
                    ) : null}
                  </span>
                  <PillButton
                    variant="quiet"
                    small
                    disabled={busy}
                    onClick={() =>
                      changeOrder(
                        o.id,
                        o.removed ? 'restore' : o.sellerCancel ? 'undo-seller-cancel' : 'remove'
                      )
                    }
                  >
                    <FormattedMessage
                      id={
                        o.removed
                          ? 'HeroDrop.reliability.admin.restore'
                          : o.sellerCancel
                          ? 'HeroDrop.reliability.admin.undoSellerCancel'
                          : 'HeroDrop.reliability.admin.remove'
                      }
                    />
                  </PillButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className={css.meta}>
              <FormattedMessage id="HeroDrop.reliability.admin.noLate" />
            </p>
          )}

          {view.cancelled?.length > 0 ? (
            <>
              <p className={css.meta}>
                <FormattedMessage id="HeroDrop.reliability.admin.cancelledIntro" />
              </p>
              <ul className={css.founders}>
                {view.cancelled.map(o => (
                  <li key={o.id} className={css.founder}>
                    <span>
                      <strong>{o.number}</strong>{' '}
                      <FormattedMessage
                        id="HeroDrop.reliability.admin.cancelledOn"
                        values={{
                          date: intl.formatDate(o.cancelledAt, { month: 'short', day: 'numeric' }),
                        }}
                      />
                    </span>
                    <PillButton
                      variant="quiet"
                      small
                      disabled={busy}
                      onClick={() => changeOrder(o.id, 'seller-cancel')}
                    >
                      <FormattedMessage id="HeroDrop.reliability.admin.sellerCancel" />
                    </PillButton>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </OneTapCard>
  );
};

export default LateShippingCard;
