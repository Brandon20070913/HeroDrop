import React, { useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { startBuyerIdCheck } from '../../util/capeswapAntiScam';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';

/**
 * CapeSwap anti-scam layer 5 at checkout: a first order of $250 or more asks a buyer with no
 * completed purchases to check their ID once, on Stripe's page. Stripe sends them back to this
 * checkout, where the order goes on. While Stripe is still checking, the message says so.
 *
 * TODO: Brandon + lawyer review before prod (these words and the privacy policy's part).
 *
 * @component
 * @param {Object} props
 * @param {{ state: 'needed'|'processing', minCents: number }} props.refusal
 * @returns {JSX.Element}
 */
const IdCheck = props => {
  const { refusal } = props;
  const intl = useIntl();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const amount = intl.formatNumber((refusal?.minCents || 25000) / 100, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });

  if (refusal?.state === 'processing') {
    return <FormattedMessage id="CapeSwapAntiScam.idCheck.processing" />;
  }

  const start = async () => {
    setBusy(true);
    setFailed(false);
    const got = await startBuyerIdCheck(
      typeof window !== 'undefined' ? window.location.pathname : ''
    );
    if (got.ok && got.url) {
      window.location.assign(got.url);
      return;
    }
    if (got.ok && got.verified) {
      window.location.reload();
      return;
    }
    setBusy(false);
    setFailed(true);
  };

  return (
    <>
      <FormattedMessage id="CapeSwapAntiScam.idCheck.needed" values={{ amount }} />
      <span className={firstsCss.requestButtons}>
        <button type="button" className={firstsCss.requestSend} disabled={busy} onClick={start}>
          <FormattedMessage
            id={busy ? 'CapeSwapAntiScam.idCheck.opening' : 'CapeSwapAntiScam.idCheck.button'}
          />
        </button>
      </span>
      {failed ? (
        <span className={firstsCss.requestError} role="alert">
          <FormattedMessage id="CapeSwapAntiScam.idCheck.failed" />
        </span>
      ) : null}
    </>
  );
};

export default IdCheck;
