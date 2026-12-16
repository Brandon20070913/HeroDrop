import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { useCapeSwapLabels } from '../../util/capeswapLabels';

import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
  ChoicePills,
  styles as oneTap,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import LabelsExtraCharges from './LabelsExtraCharges';

const ORDER_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const TEST_STATUSES = ['PRE_TRANSIT', 'TRANSIT', 'DELIVERED', 'RETURNED', 'FAILURE'];
const ERRORS = ['bad-request', 'not-found', 'not-test-label', 'setup-needed', 'busy'];

const errorOf = answer => {
  if (answer?.reason === 'not-test-label') {
    return 'not-test-label';
  }
  const code = answer?.error;
  if (code === 'limit-minute' || code === 'limit-day') {
    return 'busy';
  }
  return ERRORS.includes(code) ? code : 'failed';
};

/**
 * CapeSwap admin page: CapeSwap labels (test mode).
 *
 * Says whether CapeSwap labels are ready (and, if not, what to fix), and proves the tracking
 * (Build 5): paste an order link with a TEST label, pick a status, and the order follows the
 * label company's test number for it. The status shows on the order page for the buyer and the
 * seller. It never starts an order step or a payout.
 *
 * Shows only while the CapeSwap labels switch is on. The server checks ADMIN_USER_IDS for every
 * request. While the payout deduction is on too, the extra carrier charges box follows it
 * (LabelsExtraCharges.js).
 *
 * @component
 * @returns {JSX.Element|null}
 */
const LabelsTestCard = () => {
  const intl = useIntl();
  const isOn = useCapeSwapLabels();
  const [setup, setSetup] = useState(null);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState('TRANSIT');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(null);

  useEffect(() => {
    if (isOn) {
      firstsFetch('/api/capeswap/labels/status').then(answer =>
        setSetup(answer?.ok ? answer : { failed: true })
      );
    }
  }, [isOn]);

  if (!isOn) {
    return null;
  }

  const orderId = (value.match(ORDER_ID) || [null])[0];

  const send = e => {
    e.preventDefault();
    if (!orderId) {
      setError('bad-request');
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    firstsFetch('/api/capeswap/labels/test-tracking', { transactionId: orderId, status }).then(
      answer => {
        setBusy(false);
        if (answer?.ok && answer.tracking) {
          setDone(answer.tracking.status);
        } else {
          setError(errorOf(answer));
        }
      }
    );
  };

  const statusLabel = s => intl.formatMessage({ id: `HeroDrop.labels.tracking.status.${s}` });

  return (
    <>
      <OneTapCard
        title={intl.formatMessage({ id: 'HeroDrop.labels.admin.title' })}
        intro={intl.formatMessage({ id: 'HeroDrop.labels.admin.intro' })}
      >
        {setup ? (
          setup.failed ? (
            <StatusLine error>
              <FormattedMessage id="HeroDrop.labels.admin.setupFailed" />
            </StatusLine>
          ) : setup.on ? (
            <StatusLine>
              <FormattedMessage id="HeroDrop.labels.admin.ready" />{' '}
              <FormattedMessage
                id={
                  setup.trackingAddress
                    ? 'HeroDrop.labels.admin.trackingAddressSet'
                    : 'HeroDrop.labels.admin.trackingAddressMissing'
                }
              />
            </StatusLine>
          ) : (
            <StatusLine error>
              <FormattedMessage id="HeroDrop.labels.admin.notReady" /> {setup.fix}
            </StatusLine>
          )
        ) : null}

        <form onSubmit={send}>
          <label className={oneTap.fieldLabel} htmlFor="capeswapLabelsTestOrder">
            <FormattedMessage id="HeroDrop.labels.admin.orderLabel" />
          </label>
          <input
            id="capeswapLabelsTestOrder"
            className={oneTap.textInput}
            value={value}
            maxLength={300}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            onChange={e => setValue(e.target.value)}
            placeholder={intl.formatMessage({ id: 'HeroDrop.labels.admin.orderPlaceholder' })}
          />
          <ChoicePills
            legend={intl.formatMessage({ id: 'HeroDrop.labels.admin.statusLegend' })}
            name="capeswapLabelsTestStatus"
            options={TEST_STATUSES.map(s => ({ value: s, label: statusLabel(s) }))}
            value={status}
            onChange={setStatus}
          />
          <Actions>
            <PillButton type="submit" disabled={busy || value.trim() === ''}>
              <FormattedMessage id="HeroDrop.labels.admin.send" />
            </PillButton>
          </Actions>
        </form>

        {error ? (
          <StatusLine error>
            <FormattedMessage id={`HeroDrop.labels.admin.error.${error}`} />
          </StatusLine>
        ) : null}
        {done ? (
          <StatusLine>
            <FormattedMessage
              id="HeroDrop.labels.admin.done"
              values={{ status: statusLabel(done) }}
            />
          </StatusLine>
        ) : null}
      </OneTapCard>
      {setup?.deductionOn ? <LabelsExtraCharges /> : null}
    </>
  );
};

export default LabelsTestCard;
