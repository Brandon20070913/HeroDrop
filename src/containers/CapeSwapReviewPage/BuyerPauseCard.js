import React, { useCallback, useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useNew12 } from '../../util/capeswapNew12';
import { rulesOf } from '../../util/capeswapBuyerPauseCore';
import { NamedLink } from '../../components';

import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

const API = '/api/capeswap/admin/buyer-pause';
const ERRORS = ['bad-request', 'not-found', 'setup-needed', 'conflict', 'busy'];
const errorOf = answer => {
  const code = answer?.error;
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  return ERRORS.includes(code) ? code : 'failed';
};

const dateText = (intl, iso) =>
  iso ? intl.formatDate(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric' }) : '';

// "cancelled Dec 12, 2026" / "claim opened Dec 12, 2026"
const WhatHappened = ({ order }) => {
  const intl = useIntl();
  return order.what ? (
    <FormattedMessage
      id={`HeroDrop.new12.buyerPause.admin.what.${order.what}`}
      values={{ date: dateText(intl, order.whatAt) }}
    />
  ) : (
    <FormattedMessage id="HeroDrop.new12.buyerPause.admin.what.none" />
  );
};

// "Buying is off until Jan 14, 2027." and the rest of a buyer's pause
const PauseLine = ({ buyer }) => {
  const intl = useIntl();
  return (
    <>
      <FormattedMessage
        id={`HeroDrop.new12.buyerPause.admin.state.${buyer.state}`}
        values={{ date: dateText(intl, buyer.until) }}
      />
      {buyer.state === 'none' && buyer.liftedAt ? (
        <>
          {' '}
          <FormattedMessage
            id="HeroDrop.new12.buyerPause.admin.liftedOn"
            values={{ date: dateText(intl, buyer.liftedAt) }}
          />
        </>
      ) : null}
    </>
  );
};

const MarkButton = ({ order, busy, onChange }) =>
  order.markedAt ? (
    <PillButton variant="quiet" small disabled={busy} onClick={() => onChange(order.id, 'undo')}>
      <FormattedMessage id="HeroDrop.new12.buyerPause.admin.undo" />
    </PillButton>
  ) : order.canMark ? (
    <PillButton
      variant="secondary"
      small
      disabled={busy}
      onClick={() => onChange(order.id, 'mark')}
    >
      <FormattedMessage id="HeroDrop.new12.buyerPause.admin.mark" />
    </PillButton>
  ) : null;

/**
 * CapeSwap admin page: the buyer pause (new 12, feature 10; the Terms, 13.4).
 *
 * The owner marks an order "buyer at fault" when CapeSwap cancelled it because of the buyer
 * (for example a false claim), from the list of recent cancelled orders and claims, or by
 * pasting an order or member link. The buyer's count and pause show right away, with "Undo
 * mark" for a mistake and, for a buyer paused until they contact CapeSwap, "Turn buying back
 * on". The buyer gets no email.
 *
 * Shows only while the feature is on, and asks the server nothing while it is off. The server
 * checks ADMIN_USER_IDS for every request.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const BuyerPauseCard = () => {
  const intl = useIntl();
  const isOn = useNew12('buyerPause');
  const [value, setValue] = useState('');
  const [view, setView] = useState(null);
  const [recent, setRecent] = useState({ loading: true });
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);

  const loadRecent = useCallback(fresh => {
    firstsFetch(`${API}/recent${fresh ? '?fresh=1' : ''}`).then(answer =>
      setRecent(answer?.ok ? { loading: false, ...answer } : { loading: false, error: true })
    );
  }, []);

  useEffect(() => {
    if (isOn) {
      loadRecent(false);
    }
  }, [isOn, loadRecent]);

  if (!isOn) {
    return null;
  }

  const rules = view?.rules || recent.rules || rulesOf();

  const answered = (answer, doneId = null) => {
    setBusy(false);
    if (answer?.ok && answer.buyer) {
      setView(answer);
      setError(null);
      setDone(doneId);
      if (doneId) {
        loadRecent(true);
      }
    } else {
      setError(errorOf(answer));
      setDone(null);
    }
  };

  const lookUpId = q => {
    setBusy(true);
    firstsFetch(`${API}?q=${encodeURIComponent(`${q}`.trim().slice(0, 300))}`).then(answer =>
      answered(answer)
    );
  };

  const lookUp = e => {
    e.preventDefault();
    lookUpId(value);
  };

  const changeOrder = (transactionId, action) => {
    setBusy(true);
    firstsFetch(`${API}/order`, { transactionId, action }).then(answer =>
      answered(answer, `HeroDrop.new12.buyerPause.admin.done.${action}`)
    );
  };

  const lift = buyerId => {
    setBusy(true);
    firstsFetch(`${API}/lift`, { buyerId }).then(answer =>
      answered(answer, 'HeroDrop.new12.buyerPause.admin.done.lift')
    );
  };

  const buyer = view?.buyer;
  const focus = view?.focusOrder;
  const buyerName = name => name || intl.formatMessage({ id: 'HeroDrop.safety.thisMember' });

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.new12.buyerPause.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.new12.buyerPause.admin.intro' }, rules)}
    >
      <form onSubmit={lookUp}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapBuyerPauseLookup">
          <FormattedMessage id="HeroDrop.new12.buyerPause.admin.fieldLabel" />
        </label>
        <input
          id="capeswapBuyerPauseLookup"
          className={oneTap.textInput}
          value={value}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setValue(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.new12.buyerPause.admin.placeholder' })}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || value.trim() === ''}>
            <FormattedMessage id="HeroDrop.new12.buyerPause.admin.lookUp" />
          </PillButton>
        </Actions>
      </form>

      {error ? (
        <StatusLine error>
          <FormattedMessage id={`HeroDrop.new12.buyerPause.admin.error.${error}`} />
        </StatusLine>
      ) : done ? (
        <StatusLine>
          <FormattedMessage id={done} />
        </StatusLine>
      ) : null}

      {buyer ? (
        <div data-testid="buyer-pause-buyer">
          <p className={css.meta}>
            <NamedLink className={css.listingTitle} name="ProfilePage" params={{ id: buyer.id }}>
              {buyerName(buyer.name)}
            </NamedLink>{' '}
            <FormattedMessage
              id="HeroDrop.new12.buyerPause.admin.count"
              values={{ count: buyer.count }}
            />
          </p>
          <StatusLine error={buyer.state !== 'none'}>
            <PauseLine buyer={buyer} />
          </StatusLine>
          {buyer.state === 'until-contact' ? (
            <Actions>
              <PillButton variant="secondary" small disabled={busy} onClick={() => lift(buyer.id)}>
                <FormattedMessage id="HeroDrop.new12.buyerPause.admin.lift" />
              </PillButton>
            </Actions>
          ) : null}

          {focus && !focus.markedAt ? (
            <ul className={css.founders}>
              <li className={css.founder}>
                <span>
                  <strong>{focus.number}</strong> {focus.title ? <>{focus.title} · </> : null}
                  <WhatHappened order={focus} />
                </span>
                <MarkButton order={focus} busy={busy} onChange={changeOrder} />
              </li>
            </ul>
          ) : null}

          {view.marks?.length > 0 ? (
            <ul
              className={css.founders}
              aria-label={intl.formatMessage({ id: 'HeroDrop.new12.buyerPause.admin.marksList' })}
            >
              {view.marks.map(o => (
                <li key={o.id} className={css.founder}>
                  <span>
                    <strong>{o.number}</strong> {o.title ? <>{o.title} · </> : null}
                    <FormattedMessage
                      id="HeroDrop.new12.buyerPause.admin.markedOn"
                      values={{ date: dateText(intl, o.markedAt) }}
                    />
                  </span>
                  <MarkButton order={o} busy={busy} onChange={changeOrder} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={css.meta}>
              <FormattedMessage id="HeroDrop.new12.buyerPause.admin.noMarks" />
            </p>
          )}
        </div>
      ) : null}

      <h3 className={oneTap.fieldLabel}>
        <FormattedMessage id="HeroDrop.new12.buyerPause.admin.recentTitle" />
      </h3>
      {recent.loading ? (
        <StatusLine>
          <FormattedMessage id="HeroDrop.new12.buyerPause.admin.recentLoading" />
        </StatusLine>
      ) : recent.error ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.new12.buyerPause.admin.error.failed" />
        </StatusLine>
      ) : (recent.orders || []).length > 0 ? (
        <ul className={css.founders} data-testid="buyer-pause-recent">
          {recent.orders.map(o => (
            <li key={o.id} className={css.founder}>
              <span>
                <strong>{o.number}</strong> {o.title ? <>{o.title} · </> : null}
                {buyerName(o.buyerName)} · <WhatHappened order={o} />
                {o.markedAt ? (
                  <>
                    {' · '}
                    <FormattedMessage
                      id="HeroDrop.new12.buyerPause.admin.markedOn"
                      values={{ date: dateText(intl, o.markedAt) }}
                    />
                  </>
                ) : null}
              </span>
              <span>
                <PillButton variant="quiet" small disabled={busy} onClick={() => lookUpId(o.id)}>
                  <FormattedMessage id="HeroDrop.new12.buyerPause.admin.show" />
                </PillButton>{' '}
                <MarkButton order={o} busy={busy} onChange={changeOrder} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className={css.meta}>
          <FormattedMessage id="HeroDrop.new12.buyerPause.admin.recentEmpty" />
        </p>
      )}

      {(recent.buyers || []).length > 0 ? (
        <>
          <h3 className={oneTap.fieldLabel}>
            <FormattedMessage id="HeroDrop.new12.buyerPause.admin.buyersTitle" />
          </h3>
          <ul className={css.founders} data-testid="buyer-pause-buyers">
            {recent.buyers.map(b => (
              <li key={b.id} className={css.founder}>
                <span>
                  <strong>{buyerName(b.name)}</strong>{' '}
                  <FormattedMessage
                    id="HeroDrop.new12.buyerPause.admin.count"
                    values={{ count: b.count }}
                  />{' '}
                  · <PauseLine buyer={b} />
                </span>
                <PillButton variant="quiet" small disabled={busy} onClick={() => lookUpId(b.id)}>
                  <FormattedMessage id="HeroDrop.new12.buyerPause.admin.show" />
                </PillButton>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </OneTapCard>
  );
};

export default BuyerPauseCard;
