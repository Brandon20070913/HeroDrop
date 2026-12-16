import React, { useState } from 'react';
import classNames from 'classnames';
import { Form as FinalForm } from 'react-final-form';

import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { firstsFetch } from '../../../util/capeswapFirsts';
import { FORM_CARRIERS, OTHER_CARRIER } from '../../../util/capeswapPayoutAfterDeliveryCore';
import { CARRIERS } from '../../../util/capeswapTracking';
import configPayoutAfterDelivery from '../../../config/configPayoutAfterDelivery';
import configCapeSwapPayouts from '../../../config/configCapeSwapPayouts';
import { Button, FieldSelect, FieldTextInput, Form, Modal } from '../../../components';

import css from './ShipModal.module.css';

const ERROR_IDS = {
  number: 'HeroDrop.launch.ship.badNumber',
  save: 'HeroDrop.launch.ship.saveFailed',
  ship: 'HeroDrop.launch.ship.shipFailed',
};

/**
 * CapeSwap launch basics, Build 5: "Mark as shipped" for a shipped order. The seller picks the
 * carrier and types the tracking number; it is saved on the order first
 * (POST /api/capeswap/order-tracking), then the order is marked shipped as before, then the
 * number is sent to the buyer in the order chat (what the Shipping help tracking box did; that
 * box is left out on these orders, so the seller types the number once).
 *
 * Shown only while Build 5 is on, for orders that follow its rules (TransactionPage opens it
 * from the "I've shipped this order" button instead of marking it shipped straight away).
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {boolean} props.isOpen
 * @param {string} props.transactionId
 * @param {Function} props.onCloseModal
 * @param {Function} props.onManageDisableScrolling
 * @param {Function} props.onMarkShipped () => Promise, marks the order shipped
 * @param {Function?} props.onSendTracking message => Promise, sends a chat message; null when
 *   the chat is closed
 * @param {string?} props.focusElementId
 * @param {Object?} props.filledIn CapeSwap labels: a bought label ({ carrier, trackingNumber }),
 *   whose carrier and number start filled in. The seller still confirms them.
 * @returns {JSX.Element}
 */
const ShipModal = props => {
  const intl = useIntl();
  const {
    id,
    isOpen = false,
    transactionId,
    onCloseModal,
    onManageDisableScrolling,
    onMarkShipped,
    onSendTracking = null,
    focusElementId,
    filledIn = null,
  } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const days = configPayoutAfterDelivery.afterDeliveryDays;
  const fallbackDays = configCapeSwapPayouts.autoReceivedDays;

  // The chat message, with the number as it was saved. A failed message doesn't stop anything:
  // the number also shows on the order page.
  const sendToChat = saved => {
    if (!onSendTracking || !saved?.number) {
      return Promise.resolve();
    }
    const named = CARRIERS[saved.carrier];
    const message = named
      ? intl.formatMessage(
          { id: 'HeroDrop.shipHelp.trackingMessage' },
          { carrier: named.name, number: saved.number }
        )
      : intl.formatMessage({ id: 'HeroDrop.launch.ship.chatMessage' }, { number: saved.number });
    return Promise.resolve(onSendTracking(message)).catch(() => null);
  };

  const onSubmit = values => {
    setBusy(true);
    setError(null);
    return firstsFetch('/api/capeswap/order-tracking', {
      transactionId,
      carrier: values.carrier,
      number: values.number,
    }).then(answer => {
      if (!answer.ok) {
        setBusy(false);
        setError(answer.reason === 'number' ? 'number' : 'save');
        return null;
      }
      return Promise.resolve(onMarkShipped())
        .then(result => {
          // The order step answers with a failed action instead of throwing
          if (result?.error) {
            throw result.error;
          }
          return sendToChat(answer.tracking);
        })
        .then(() => {
          setBusy(false);
          onCloseModal();
        })
        .catch(() => {
          setBusy(false);
          setError('ship');
        });
    });
  };

  return (
    <Modal
      id={id}
      containerClassName={css.root}
      contentClassName={css.modalContent}
      isOpen={isOpen}
      onClose={onCloseModal}
      onManageDisableScrolling={onManageDisableScrolling}
      focusElementId={focusElementId}
      usePortal
      closeButtonMessage={intl.formatMessage({ id: 'HeroDrop.launch.ship.close' })}
    >
      <p className={css.modalTitle}>
        <FormattedMessage id="HeroDrop.launch.ship.title" />
      </p>
      <p className={css.modalMessage}>
        <FormattedMessage id="HeroDrop.launch.ship.intro" values={{ days }} />
        {onSendTracking ? (
          <>
            {' '}
            <FormattedMessage id="HeroDrop.launch.ship.chatNote" />
          </>
        ) : null}
      </p>
      <FinalForm
        onSubmit={onSubmit}
        initialValues={
          filledIn && FORM_CARRIERS.includes(filledIn.carrier)
            ? { carrier: filledIn.carrier, number: filledIn.trackingNumber || '' }
            : { carrier: '', number: '' }
        }
        render={({ handleSubmit, values, invalid }) => (
          <Form className={css.formRoot} onSubmit={handleSubmit}>
            <FieldSelect
              className={css.field}
              id={`${id}.carrier`}
              name="carrier"
              label={intl.formatMessage({ id: 'HeroDrop.launch.ship.carrierLabel' })}
              validate={value =>
                FORM_CARRIERS.includes(value)
                  ? undefined
                  : intl.formatMessage({ id: 'HeroDrop.launch.ship.carrierRequired' })
              }
            >
              <option value="" disabled>
                {intl.formatMessage({ id: 'HeroDrop.launch.ship.carrierPlaceholder' })}
              </option>
              {FORM_CARRIERS.map(carrier => (
                <option key={carrier} value={carrier}>
                  {intl.formatMessage({ id: `HeroDrop.launch.ship.carrier.${carrier}` })}
                </option>
              ))}
            </FieldSelect>
            {values.carrier === OTHER_CARRIER ? (
              <p className={css.note}>
                <FormattedMessage id="HeroDrop.launch.ship.otherNote" values={{ fallbackDays }} />
              </p>
            ) : null}
            <FieldTextInput
              className={css.field}
              type="text"
              id={`${id}.number`}
              name="number"
              autoComplete="off"
              spellCheck={false}
              label={intl.formatMessage({ id: 'HeroDrop.launch.ship.numberLabel' })}
              placeholder={intl.formatMessage({ id: 'HeroDrop.launch.ship.numberPlaceholder' })}
              validate={value =>
                `${value || ''}`.trim()
                  ? undefined
                  : intl.formatMessage({ id: 'HeroDrop.launch.ship.numberRequired' })
              }
            />
            <p className={classNames(css.error, { [css.errorEmpty]: !error })} role="alert">
              {error ? <FormattedMessage id={ERROR_IDS[error]} /> : null}
            </p>
            <Button
              className={css.submitButton}
              type="submit"
              inProgress={busy}
              disabled={invalid || busy}
            >
              <FormattedMessage id="HeroDrop.launch.ship.submit" />
            </Button>
          </Form>
        )}
      />
    </Modal>
  );
};

export default ShipModal;
