import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import labelsCore from '../../util/capeswapLabelsCore';

import {
  OneTapCard,
  PillButton,
  LinkButton,
  Actions,
  StatusLine,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

const ORDER_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const ERRORS = ['bad-request', 'not-found', 'setup-needed', 'busy'];
const REASONS = ['amount', 'too-many', 'gone'];

const errorOf = answer => {
  if (REASONS.includes(answer?.reason)) {
    return `adminExtra.error.${answer.reason}`;
  }
  const code = answer?.error;
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'admin.error.busy';
  }
  return `admin.error.${ERRORS.includes(code) ? code : 'failed'}`;
};

// "4.10" or "$4.10" -> 410; anything else -> null
const centsOf = text => {
  const m = `${text || ''}`.trim().match(/^\$?\s*(\d{1,4})(?:\.(\d{1,2}))?$/);
  if (!m) {
    return null;
  }
  const cents = Number(m[1]) * 100 + Number((m[2] || '0').padEnd(2, '0'));
  return cents > 0 && cents <= labelsCore.EXTRA_MAX_CENTS ? cents : null;
};

/**
 * CapeSwap admin page, seller pays (Build 5): what the carrier charged after a label was bought.
 *
 * The label company's bill shows a carrier's extra charge (an "adjustment", for example when the
 * box was bigger or heavier than typed); its API doesn't. Paste the order link, type the amount
 * from the bill and an optional note, and the seller owes it: it comes out of their next sale
 * like the label (Brandon, December 16, 2026). The seller sees the charge and the note on the
 * order page. A charge typed by mistake can be removed.
 *
 * Shows only while the payout deduction is on. The server checks ADMIN_USER_IDS for every
 * request.
 *
 * @component
 * @returns {JSX.Element}
 */
const LabelsExtraCharges = () => {
  const intl = useIntl();
  const [value, setValue] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);
  const [shown, setShown] = useState(null);

  const orderId = (value.match(ORDER_ID) || [null])[0];
  const money = cents => intl.formatNumber(cents / 100, { style: 'currency', currency: 'USD' });

  const send = (action, extra = {}) => {
    if (!orderId) {
      setError('admin.error.bad-request');
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    firstsFetch('/api/capeswap/labels/extra-charge', {
      transactionId: orderId,
      action,
      ...extra,
    }).then(answer => {
      setBusy(false);
      if (answer?.ok && Array.isArray(answer.extras)) {
        setShown({ orderId, extras: answer.extras, labelCents: answer.labelCents });
        if (action === 'add') {
          setAmount('');
          setNote('');
          setDone('added');
        } else if (action === 'remove') {
          setDone('removed');
        }
      } else {
        setError(errorOf(answer));
      }
    });
  };

  const add = e => {
    e.preventDefault();
    const cents = centsOf(amount);
    if (!cents) {
      setError('adminExtra.error.amount');
      return;
    }
    send('add', { cents, note: note.trim() });
  };

  const list = shown && shown.orderId === orderId ? shown : null;
  const extraCents = list ? list.extras.reduce((sum, e) => sum + e.cents, 0) : 0;

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.labels.adminExtra.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.labels.adminExtra.intro' })}
    >
      <form onSubmit={add}>
        <label className={oneTap.fieldLabel} htmlFor="capeswapLabelsExtraOrder">
          <FormattedMessage id="HeroDrop.labels.admin.orderLabel" />
        </label>
        <input
          id="capeswapLabelsExtraOrder"
          className={oneTap.textInput}
          value={value}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={e => setValue(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.labels.admin.orderPlaceholder' })}
        />
        <label className={oneTap.fieldLabel} htmlFor="capeswapLabelsExtraAmount">
          <FormattedMessage id="HeroDrop.labels.adminExtra.amountLabel" />
        </label>
        <input
          id="capeswapLabelsExtraAmount"
          className={oneTap.textInput}
          value={amount}
          maxLength={10}
          inputMode="decimal"
          onChange={e => setAmount(e.target.value)}
          placeholder="4.10"
        />
        <label className={oneTap.fieldLabel} htmlFor="capeswapLabelsExtraNote">
          <FormattedMessage id="HeroDrop.labels.adminExtra.noteLabel" />
        </label>
        <input
          id="capeswapLabelsExtraNote"
          className={oneTap.textInput}
          value={note}
          maxLength={labelsCore.EXTRA_NOTE_MAX}
          onChange={e => setNote(e.target.value)}
          placeholder={intl.formatMessage({ id: 'HeroDrop.labels.adminExtra.notePlaceholder' })}
        />
        <Actions>
          <PillButton type="submit" disabled={busy || value.trim() === ''}>
            <FormattedMessage id="HeroDrop.labels.adminExtra.add" />
          </PillButton>
          <PillButton
            variant="secondary"
            disabled={busy || value.trim() === ''}
            onClick={() => send('show')}
          >
            <FormattedMessage id="HeroDrop.labels.adminExtra.show" />
          </PillButton>
        </Actions>
      </form>

      {error ? (
        <StatusLine error>
          <FormattedMessage id={`HeroDrop.labels.${error}`} />
        </StatusLine>
      ) : null}
      {done ? (
        <StatusLine>
          <FormattedMessage id={`HeroDrop.labels.adminExtra.${done}`} />
        </StatusLine>
      ) : null}

      {list ? (
        <>
          <StatusLine>
            <FormattedMessage
              id={
                list.extras.length > 0
                  ? 'HeroDrop.labels.adminExtra.total'
                  : 'HeroDrop.labels.adminExtra.none'
              }
              values={{
                label: Number.isInteger(list.labelCents) ? money(list.labelCents) : '',
                extra: money(extraCents),
              }}
            />
          </StatusLine>
          {list.extras.map(e => (
            <StatusLine key={e.id}>
              <FormattedMessage
                id="HeroDrop.labels.adminExtra.line"
                values={{
                  amount: money(e.cents),
                  date: e.at ? intl.formatDate(e.at, { month: 'short', day: 'numeric' }) : '',
                  note: e.note || '',
                }}
              />{' '}
              <LinkButton disabled={busy} onClick={() => send('remove', { id: e.id })}>
                <FormattedMessage id="HeroDrop.labels.adminExtra.remove" />
              </LinkButton>
            </StatusLine>
          ))}
        </>
      ) : null}
    </OneTapCard>
  );
};

export default LabelsExtraCharges;
