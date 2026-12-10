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

const HALTED_TEXTS = {
  quota: 'HeroDrop.cartReminder.admin.haltedQuota',
  rate: 'HeroDrop.cartReminder.admin.haltedRate',
  setup: 'HeroDrop.cartReminder.admin.haltedSetup',
};

/**
 * Which sentence says where the email service stands, from the server's answer.
 */
const serviceTextOf = data => {
  if (data.practiceRun) {
    return 'HeroDrop.cartReminder.admin.practice';
  }
  if (data.service) {
    return 'HeroDrop.cartReminder.admin.serviceOn';
  }
  if (data.notRunning === 'no-integration-keys') {
    return 'HeroDrop.cartReminder.admin.noKeys';
  }
  if (data.unknownService) {
    return 'HeroDrop.cartReminder.admin.unknownService';
  }
  if (data.chosen && data.keySet === false) {
    return 'HeroDrop.cartReminder.admin.noApiKey';
  }
  if (data.chosen && !data.fromSet) {
    return 'HeroDrop.cartReminder.admin.noFrom';
  }
  if (data.chosen && !data.postalSet) {
    return 'HeroDrop.cartReminder.admin.noPostal';
  }
  return 'HeroDrop.cartReminder.admin.noService';
};

/**
 * CapeSwap admin page: Cart reminder emails (22 features, 11).
 *
 * It says whether an email service is connected (until one is, nothing is sent), shows the
 * counts of the server's last look at the carts, and lets the admin read the email their own
 * cart would get right now. The preview sends and saves nothing. Once a real service is
 * connected, one more button sends that email to the admin's own address, to see it arrive.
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
  const [test, setTest] = useState(null);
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
    setTest(null);
    safetyFetch('/api/capeswap/admin/cart-reminders/preview', {}).then(answer => {
      setBusy(false);
      setPreview(answer);
    });
  };

  const sendTest = () => {
    setBusy(true);
    setTest(null);
    safetyFetch('/api/capeswap/admin/cart-reminders/test', {}).then(answer => {
      setBusy(false);
      setTest(answer);
    });
  };

  const run = data.lastRun;
  const haltedText = run?.halted ? HALTED_TEXTS[run.halted] : null;
  const canSend = !!data.service && !data.practiceRun;
  const hasPreview = preview?.ok && !!preview.subject;

  return (
    <OneTapCard
      title={intl.formatMessage({ id: 'HeroDrop.cartReminder.admin.title' })}
      intro={intl.formatMessage({ id: 'HeroDrop.cartReminder.admin.intro' })}
    >
      <StatusLine error={!data.service}>
        <FormattedMessage
          id={serviceTextOf(data)}
          values={{ service: data.service || data.chosen }}
        />
      </StatusLine>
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
      {haltedText ? (
        <StatusLine error>
          <FormattedMessage id={haltedText} />
        </StatusLine>
      ) : null}
      <Actions>
        <PillButton variant="secondary" small onClick={showPreview} disabled={busy}>
          <FormattedMessage id="HeroDrop.cartReminder.admin.previewButton" />
        </PillButton>
      </Actions>
      {hasPreview ? (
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
      {hasPreview && canSend ? (
        <>
          <Actions>
            <PillButton variant="secondary" small onClick={sendTest} disabled={busy}>
              <FormattedMessage id="HeroDrop.cartReminder.admin.testButton" />
            </PillButton>
          </Actions>
          <p className={css.meta}>
            <FormattedMessage id="HeroDrop.cartReminder.admin.testNote" />
          </p>
          {test?.ok && test.sent ? (
            <StatusLine>
              <FormattedMessage id="HeroDrop.cartReminder.admin.testSent" />
            </StatusLine>
          ) : test?.ok ? (
            <p className={css.meta} role="status">
              <FormattedMessage id="HeroDrop.cartReminder.admin.previewEmpty" />
            </p>
          ) : test?.reason === 'refused' && test.detail ? (
            <StatusLine error>
              <FormattedMessage
                id="HeroDrop.cartReminder.admin.testRefused"
                values={{ service: test.service || data.service, detail: test.detail }}
              />
            </StatusLine>
          ) : test ? (
            <StatusLine error>
              <FormattedMessage id="HeroDrop.cartReminder.admin.testFailed" />
            </StatusLine>
          ) : null}
        </>
      ) : null}
    </OneTapCard>
  );
};

export default CartReminderCard;
