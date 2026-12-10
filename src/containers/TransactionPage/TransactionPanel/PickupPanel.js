import React, { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { useConfiguration } from '../../../context/configurationContext';
import { types as sdkTypes } from '../../../util/sdkLoader';
import { useFeature22 } from '../../../util/capeswapFeatures22';
import { useMounted } from '../../../util/capeswapSafety';
import { confirmPickup, fetchPickup, spacedCode } from '../../../util/capeswapPickup';
import { PillButton } from '../../../components/CapeSwapOneTap/CapeSwapOneTap';
import css from '../../../components/CapeSwapPickup/CapeSwapPickup.module.css';

import { fetchTransaction } from '../TransactionPage.duck';

const { UUID } = sdkTypes;

/**
 * CapeSwap Local pickup with a handoff code (22 features, 9): the pickup card on an order
 * page.
 *
 * - Both sides see "Meet in a busy public place" and, once the order is paid, the pickup
 *   address (it comes from this site's server, never from the public listing).
 * - The buyer sees their 6-digit handoff code.
 * - The seller types the buyer's code to finish the handoff. A wrong code says how many tries
 *   are left; the 5th locks the box for an hour.
 *
 * Nothing shows while the feature is switched off, or before the page is in the browser.
 *
 * @component
 * @param {Object} props
 * @param {string} props.transactionId
 * @param {string} props.transactionRole 'customer' or 'provider'
 * @param {string?} props.lastTransition the order's last step: the card reads again when it moves
 * @returns {JSX.Element|null}
 */
const PickupPanel = ({ transactionId, transactionRole, lastTransition }) => {
  const intl = useIntl();
  const dispatch = useDispatch();
  const config = useConfiguration();
  const isOn = useFeature22('localPickup');
  const mounted = useMounted();
  const [info, setInfo] = useState(null);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);
  const [justDone, setJustDone] = useState(false);

  useEffect(() => {
    if (!isOn || !mounted || !transactionId) {
      return undefined;
    }
    let live = true;
    fetchPickup(transactionId).then(answer => {
      if (live) {
        setInfo(answer);
      }
    });
    return () => {
      live = false;
    };
  }, [isOn, mounted, transactionId, lastTransition]);

  if (!isOn || !mounted || !transactionId) {
    return null;
  }

  const isSeller = transactionRole === 'provider';
  const loaded = info?.ok === true;
  const state = loaded ? info.state : null;
  const waiting = state === 'waiting';
  const locked = problem?.reason === 'locked' || (waiting && info.locked && !problem);
  const minutesLeft = problem?.reason === 'locked' ? problem.minutesLeft : info?.minutesLeft;

  const onSubmit = e => {
    e.preventDefault();
    const code = typed.replace(/\D/g, '');
    if (busy || code.length !== 6) {
      setProblem({ reason: 'format' });
      return;
    }
    setBusy(true);
    setProblem(null);
    confirmPickup(transactionId, code).then(answer => {
      setBusy(false);
      if (answer?.ok) {
        setJustDone(true);
        setTyped('');
        // The order moved on: read it again, so the page shows its new step
        dispatch(fetchTransaction(new UUID(transactionId), transactionRole, config));
        return;
      }
      setTyped('');
      setProblem({
        reason: answer?.reason || (answer?.error === 'setup-needed' ? 'setup' : 'failed'),
        triesLeft: answer?.triesLeft,
        minutesLeft: answer?.minutesLeft,
      });
    });
  };

  const problemText = !problem
    ? null
    : problem.reason === 'wrong'
    ? intl.formatMessage({ id: 'HeroDrop.pickup.order.wrong' }, { triesLeft: problem.triesLeft })
    : problem.reason === 'format'
    ? intl.formatMessage({ id: 'HeroDrop.pickup.order.format' })
    : problem.reason === 'closed'
    ? intl.formatMessage({ id: 'HeroDrop.pickup.order.closed' })
    : problem.reason === 'setup'
    ? intl.formatMessage({ id: 'HeroDrop.pickup.order.setup' })
    : problem.reason === 'locked'
    ? null
    : intl.formatMessage({ id: 'HeroDrop.pickup.order.failed' });

  return (
    <section className={css.panel} data-testid="pickup-panel" aria-labelledby="pickup-panel-title">
      <h3 className={css.panelTitle} id="pickup-panel-title">
        <FormattedMessage id="HeroDrop.pickup.order.title" />
      </h3>
      <p className={css.safety}>
        <FormattedMessage id="HeroDrop.pickup.safety" />
      </p>

      {!info ? (
        <p className={css.text} role="status">
          <FormattedMessage id="HeroDrop.pickup.order.loading" />
        </p>
      ) : !loaded ? (
        <p className={css.error} role="alert">
          <FormattedMessage id="HeroDrop.pickup.order.loadFailed" />
        </p>
      ) : (
        <>
          <p className={css.label}>
            <FormattedMessage id="HeroDrop.pickup.order.addressLabel" />
          </p>
          {info.address ? (
            <p className={css.value} data-testid="pickup-address">
              {info.address}
            </p>
          ) : (
            <p className={css.text}>
              <FormattedMessage
                id={
                  state === 'unpaid'
                    ? 'HeroDrop.pickup.order.addressLater'
                    : state === 'closed'
                    ? 'HeroDrop.pickup.order.closed'
                    : isSeller
                    ? 'HeroDrop.pickup.order.addressMissingSeller'
                    : 'HeroDrop.pickup.order.addressMissing'
                }
              />
            </p>
          )}

          {waiting && !isSeller && info.code ? (
            <>
              <p className={css.label}>
                <FormattedMessage id="HeroDrop.pickup.order.codeLabel" />
              </p>
              <p
                className={css.code}
                data-testid="pickup-code"
                aria-label={info.code.split('').join(' ')}
              >
                {spacedCode(info.code)}
              </p>
              <p className={css.text}>
                <FormattedMessage id="HeroDrop.pickup.order.codeHelp" />
              </p>
            </>
          ) : null}

          {waiting && isSeller && !justDone ? (
            <form className={css.form} onSubmit={onSubmit} noValidate>
              <label className={css.label} htmlFor="pickup-code-input">
                <FormattedMessage id="HeroDrop.pickup.order.enterLabel" />
              </label>
              <div className={css.codeRow}>
                <input
                  id="pickup-code-input"
                  className={css.codeInput}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={7}
                  value={typed}
                  disabled={busy || locked}
                  onChange={e => setTyped(e.target.value.replace(/[^\d\s]/g, ''))}
                  aria-describedby="pickup-code-help"
                />
                <PillButton type="submit" variant="primary" disabled={busy || locked}>
                  <FormattedMessage id="HeroDrop.pickup.order.enterButton" />
                </PillButton>
              </div>
              <p className={css.text} id="pickup-code-help">
                <FormattedMessage id="HeroDrop.pickup.order.enterHelp" />
              </p>
              {locked ? (
                <p className={css.error} role="alert" data-testid="pickup-locked">
                  <FormattedMessage
                    id="HeroDrop.pickup.order.locked"
                    values={{ minutes: minutesLeft || 60 }}
                  />
                </p>
              ) : problemText ? (
                <p className={css.error} role="alert">
                  {problemText}
                </p>
              ) : null}
            </form>
          ) : null}

          {justDone || state === 'done' ? (
            <p className={css.good} role="status" data-testid="pickup-done">
              <FormattedMessage id="HeroDrop.pickup.order.done" />
            </p>
          ) : null}
        </>
      )}
    </section>
  );
};

export default PickupPanel;
