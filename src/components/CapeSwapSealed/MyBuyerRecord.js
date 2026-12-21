import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import { FormattedMessage } from '../../util/reactIntl';
import { sealedSettingsOf } from '../../ducks/capeswapSealed.duck';
import { fetchMyRecord } from '../../util/capeswapSealed';
import settings from '../../config/configSealedProtection';
import { BuyerRecordCard } from './SealedOrderPanel';

import css from './CapeSwapSealed.module.css';

/**
 * CapeSwap sealed item protection, Fix 4: the member's own record as a buyer, on the account
 * page. Sellers see the same record on every order. Asked for after the page is on screen
 * (the server draws pages signed out), and only while the protection is on.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const MyBuyerRecord = () => {
  const sealedSettings = useSelector(sealedSettingsOf);
  const sealedOn = sealedSettings.on;
  // Anti-swap round 2: trusted-only listings start at $150
  const antiSwap = sealedSettings.antiSwap === true;
  const [answer, setAnswer] = useState(null);
  useEffect(() => {
    if (!sealedOn) {
      return undefined;
    }
    let live = true;
    fetchMyRecord().then(got => {
      if (live) {
        setAnswer(got?.ok ? got : { failed: true });
      }
    });
    return () => {
      live = false;
    };
  }, [sealedOn]);
  if (!sealedOn || !answer) {
    return null;
  }
  return (
    <section className={css.checkoutBox} aria-labelledby="capeswap-my-record">
      <h2 id="capeswap-my-record" className={css.title}>
        <FormattedMessage id="CapeSwapSealed.myRecord.title" />
      </h2>
      {answer.failed ? (
        <p>
          <FormattedMessage id="CapeSwapSealed.record.failed" />
        </p>
      ) : (
        <>
          <p>
            <FormattedMessage id="CapeSwapSealed.myRecord.intro" />
          </p>
          <BuyerRecordCard record={answer.record} />
          <p>
            {answer.trusted ? (
              <FormattedMessage id="CapeSwapSealed.myRecord.trusted" />
            ) : answer.gap?.hasLostClaim ? (
              <FormattedMessage id="CapeSwapSealed.myRecord.notTrustedLost" />
            ) : (
              <FormattedMessage
                id={
                  antiSwap
                    ? 'CapeSwapAntiSwap.myRecord.notTrusted'
                    : 'CapeSwapSealed.myRecord.notTrusted'
                }
                values={{
                  count: answer.gap?.purchasesNeeded ?? settings.trusted.minCompletedPurchases,
                }}
              />
            )}
          </p>
        </>
      )}
    </section>
  );
};

export default MyBuyerRecord;
