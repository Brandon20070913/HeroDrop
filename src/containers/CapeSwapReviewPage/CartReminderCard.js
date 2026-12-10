import React, { useEffect, useState } from 'react';

import { FormattedMessage, useIntl } from '../../util/reactIntl';
import { safetyFetch, useFeature22 } from '../../util/capeswapFeatures22';

import {
  OneTapCard,
  PillButton,
  Actions,
  StatusLine,
} from '../../components/CapeSwapOneTap/CapeSwapOneTap';

import css from './CapeSwapReviewPage.module.css';

/**
 * CapeSwap admin page: Cart reminder emails (22 features, 11).
 *
 * It says whether an email service is connected (until one is, nothing is sent), shows the
 * counts of the server's last look at the carts, and lets the admin read the email their own
 * cart would get right now. The preview sends and saves nothing.
 *
 * Shows only while the feature is switched on. The server checks ADMIN_USER_IDS for every
 * request.
 *
 * @component
 * @returns {JSX.Element|null}
 */
const CartReminderCard = () => {
  const intl = useIntl();
  const isOn = useFeature22('cartReminder');
  const [data, setData] = useState(null);
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOn) {
      return undefined;
    }
    let live = true;
    safetyFetch('/api/capeswap/admin/cart-reminders').then(answer => {
      if (live) {
        setData(answer);
      }
    });
    return () => {
      live = false;
    };
  }, [isOn]);

  if (!isOn || !data?.ok) {
    return null;
  }

  const showPreview = () => {
    setBusy(true);
    safetyFetch('/api/capeswap/admin/cart-reminders/preview', {}).then(answer => {
      setBusy(false);
      setPreview(answer);
    });
  };

  const serviceId = data.practiceRun
    ? 'HeroDrop.cartReminder.admin.practice'
    : data.service
    ? 'HeroDrop.cartReminder.admin.serviceOn'
    : data.notRunning === 'no-integration-keys'
    ? 'HeroDrop.cartReminder.admin.noKeys'
    : 'HeroDrop.cartReminder.admin.noService';
  const run = data.lastRun;

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.cartReminder.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.cartReminder.admin.intro' })}
    >
      <StatusLine error={!data.service}>
        <FormattedMessage id={serviceId} values={{ service: data.service }} />
      </StatusLine>
      {data.service && !data.practiceRun && !data.postalSet ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.cartReminder.admin.noPostal" />
        </StatusLine>
      ) : null}
      <p className={css.meta} data-testid="cart-reminder-last-look">
        {run?.at ? (
          <FormattedMessage
            id="HeroDrop.cartReminder.admin.lastLook"
            values={{
              when: intl.formatDate(run.at, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              }),
              carts: run.carts || 0,
              emailed: run.emailed || 0,
              wouldEmail: run.wouldEmail || 0,
            }}
          />
        ) : (
          <FormattedMessage id="HeroDrop.cartReminder.admin.noLook" />
        )}
      </p>
      <Actions>
        <PillButton variant="secondary" small onClick={showPreview} disabled={busy}>
          <FormattedMessage id="HeroDrop.cartReminder.admin.previewButton" />
        </PillButton>
      </Actions>
      {preview?.ok && preview.subject ? (
        <div data-testid="cart-reminder-preview">
          <p className={css.meta}>
            <strong>
              <FormattedMessage id="HeroDrop.cartReminder.admin.previewSubject" />
            </strong>{' '}
            {preview.subject}
          </p>
          <pre className={css.emailPreview}>{preview.text}</pre>
        </div>
      ) : preview?.ok ? (
        <p className={css.meta} role="status">
          <FormattedMessage id="HeroDrop.cartReminder.admin.previewEmpty" />
        </p>
      ) : preview ? (
        <StatusLine error>
          <FormattedMessage id="HeroDrop.cartReminder.admin.previewFailed" />
        </StatusLine>
      ) : null}
    </OneTapCard>
  );
};

export default CartReminderCard;
