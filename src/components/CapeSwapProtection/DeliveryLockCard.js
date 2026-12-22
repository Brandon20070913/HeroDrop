import React, { useState } from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { firstsFetch } from '../../util/capeswapFirsts';
import { deliveryLockStateOf, useProtection } from '../../util/capeswapProtection';

import firstsCss from '../CapeSwapFirsts/CapeSwapFirsts.module.css';
import sealedCss from '../CapeSwapSealed/CapeSwapSealed.module.css';

const T = 'CapeSwapProtection.order.lock';

/**
 * CapeSwap protection suite, Phase 3.2: "Signature at delivery" on a paid order that hasn't
 * shipped. From one amount on every CapeSwap label asks for a signature; below it the buyer or the
 * seller can ask for one, until the label is bought. It says what the label really asks the
 * carrier for, and nothing about address changes: the label company can't block those.
 *
 * @param {Object} props
 * @param {Object} props.transaction
 * @param {string} props.role 'customer' or 'provider'
 */
const DeliveryLockCard = ({ transaction, role }) => {
  const protection = useProtection();
  const [saved, setSaved] = useState(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const metadata = transaction?.attributes?.metadata || {};
  const lock = deliveryLockStateOf(
    saved
      ? {
          ...transaction,
          attributes: {
            ...transaction.attributes,
            metadata: { ...metadata, capeswapDeliveryLock: saved },
          },
        }
      : transaction,
    protection
  );
  if (!lock.level) {
    return null;
  }

  const ask = wanted => {
    setBusy(true);
    setFailed(false);
    firstsFetch('/api/capeswap/protection/delivery-lock', {
      transactionId: transaction.id.uuid,
      wanted,
    }).then(answer => {
      setBusy(false);
      if (answer.ok && answer.saved) {
        setSaved(answer.saved);
      } else {
        setFailed(true);
      }
    });
  };

  const isSeller = role === 'provider';
  const textId = lock.applied
    ? lock.applied.signature
      ? 'applied'
      : 'notApplied'
    : lock.level === 'required'
    ? 'required'
    : lock.wantedBy === role
    ? 'mine'
    : lock.wantedBy
    ? isSeller
      ? 'buyerAsked'
      : 'sellerAsked'
    : isSeller
    ? 'offerSeller'
    : 'offerBuyer';
  return (
    <section className={firstsCss.weatherPanel}>
      <h3 className={sealedCss.title}>
        <FormattedMessage id={`${T}.title`} />
      </h3>
      <p className={firstsCss.headsUpLine}>
        <FormattedMessage id={`${T}.${textId}`} />
      </p>
      {lock.open && (!lock.wantedBy || lock.wantedBy === role) ? (
        <div className={firstsCss.requestButtons}>
          <button
            type="button"
            className={firstsCss.requestSend}
            disabled={busy}
            onClick={() => ask(!lock.wantedBy)}
          >
            <FormattedMessage
              id={busy ? 'CapeSwapSealed.sending' : `${T}.${lock.wantedBy ? 'takeBack' : 'ask'}`}
            />
          </button>
        </div>
      ) : null}
      {failed ? (
        <p className={firstsCss.requestError} role="alert">
          <FormattedMessage id={`${T}.failed`} />
        </p>
      ) : null}
    </section>
  );
};

export default DeliveryLockCard;
