import React from 'react';
import classNames from 'classnames';
import { Form as FinalForm } from 'react-final-form';

import { useConfiguration } from '../../../context/configurationContext';
import { FormattedMessage, useIntl } from '../../../util/reactIntl';
import { propTypes } from '../../../util/types';
import { required } from '../../../util/validators';

import configCapeSwapTrust from '../../../config/configCapeSwapTrust';
import {
  FieldRadioButton,
  FieldTextInput,
  Form,
  IconDisputeOrder,
  Modal,
  Button,
} from '../../../components';
import { RepairLink } from '../../../components/CapeSwapFirsts/RepairLink';

import PhotosByEmail from './PhotosByEmail';
import css from './DisputeModal.module.css';

// Trust rebuild 3-3: the claim form asks what went wrong. Only "Not as described" counts
// against the seller's Truth Teller badge.
const isClaimReasonOn = () => configCapeSwapTrust.switches?.claimReason === true;
// 6-3 "Fake or bootleg" is offered only while its switch (fakeClaimReason) is on
const claimReasons = () =>
  (configCapeSwapTrust.claimReasons || []).filter(
    reason =>
      reason !== configCapeSwapTrust.fakeReason ||
      configCapeSwapTrust.switches?.fakeClaimReason === true
  );

const validateReason = values =>
  isClaimReasonOn() && !claimReasons().includes(values?.disputeReasonType)
    ? { disputeReasonType: 'required' }
    : {};

const ClaimReasonMaybe = ({ formId, intl }) =>
  isClaimReasonOn() ? (
    <fieldset className={css.reasonGroup}>
      <legend className={css.reasonTitle}>
        <FormattedMessage id="HeroDrop.claimReason.title" />
      </legend>
      <p className={css.reasonHint}>
        <FormattedMessage id="HeroDrop.claimReason.hint" />
      </p>
      {claimReasons().map(reason => (
        <FieldRadioButton
          key={reason}
          className={css.reasonOption}
          id={`${formId || 'dispute'}.reason.${reason}`}
          name="disputeReasonType"
          value={reason}
          label={intl.formatMessage({ id: `HeroDrop.claimReason.${reason}` })}
        />
      ))}
    </fieldset>
  ) : null;

const DisputeForm = props => (
  <FinalForm
    {...props}
    validate={validateReason}
    render={fieldRenderProps => {
      const {
        className,
        rootClassName,
        disabled,
        handleSubmit,
        intl,
        formId,
        invalid,
        disputeSubmitted,
        disputeError,
        disputeInProgress,
      } = fieldRenderProps;

      const errorMessageMaybe = disputeError ? (
        <FormattedMessage id="DisputeModal.disputeSubmitFailed" />
      ) : null;

      const classes = classNames(rootClassName || css.formRoot, className);
      const submitInProgress = disputeInProgress;
      const submitDisabled = invalid || disabled || submitInProgress || disputeSubmitted;

      return (
        <Form className={classes} onSubmit={handleSubmit}>
          <ClaimReasonMaybe formId={formId} intl={intl} />
          <FieldTextInput
            className={css.disputeMessage}
            type="textarea"
            id={formId ? `${formId}.disputeReason` : 'disputeReason'}
            name="disputeReason"
            label={intl.formatMessage({ id: 'DisputeModal.label' })}
            placeholder={intl.formatMessage({ id: 'DisputeModal.disputePlaceholder' })}
            validate={required(intl.formatMessage({ id: 'DisputeModal.disputeReasonRequired' }))}
          />
          <p className={css.errorPlaceholder}>{errorMessageMaybe}</p>
          <Button
            className={css.submitButton}
            type="submit"
            inProgress={disputeInProgress}
            disabled={submitDisabled}
            ready={disputeSubmitted}
          >
            {intl.formatMessage({ id: 'DisputeModal.submit' })}
          </Button>
        </Form>
      );
    }}
  />
);

// Show dispute form
const DisputeInfo = props => {
  const config = useConfiguration();
  const marketplaceName = config.marketplaceName;

  return (
    <>
      <p className={css.modalTitle}>
        <FormattedMessage id="DisputeModal.title" />
      </p>
      <p className={css.modalMessage}>
        <FormattedMessage id="DisputeModal.description" values={{ marketplaceName }} />
      </p>
      <p className={css.modalMessage}>
        <PhotosByEmail messageId="HeroDrop.dispute.photosByEmail" orderId={props.orderId} />
      </p>
      {/* CapeSwap Repair Desk (20): an extra option, it doesn't change the claim or refund */}
      <RepairLink withRefundNote />
      <DisputeForm
        onSubmit={props.onDisputeOrder}
        disputeSubmitted={props.disputeSubmitted}
        disputeInProgress={props.disputeInProgress}
        disputeError={props.disputeError}
        intl={props.intl}
      />
    </>
  );
};

// Show info that dispute form has been sent already.
const DisputeSentInfo = props => (
  <>
    <p className={css.modalTitle}>
      <FormattedMessage id="DisputeModal.sentTitle" />
    </p>
    <p className={css.modalMessage}>
      <FormattedMessage id="DisputeModal.sentMessage" />
    </p>
    <p className={css.modalMessage}>
      <FormattedMessage id="DisputeModal.sentNextStep" />
    </p>
  </>
);

/**
 * Dispute modal
 *
 * @component
 * @param {Object} props - The props
 * @param {string} [props.className] - Custom class that extends the default class for the root element
 * @param {string} [props.rootClassName] - Custom class that extends the default class for the root element
 * @param {string} props.id - The id
 * @param {boolean} props.isOpen - Whether the modal is open
 * @param {Function} props.onCloseModal - The on close modal function
 * @param {Function} props.onManageDisableScrolling - The on manage disable scrolling function
 * @param {Function} props.onDisputeOrder - The on dispute order function
 * @param {boolean} props.disputeSubmitted - Whether the dispute is submitted
 * @param {boolean} props.disputeInProgress - Whether the dispute is in progress
 * @param {propTypes.error} props.disputeError - The dispute error
 * @returns {JSX.Element} The DisputeModal component
 */
const DisputeModal = props => {
  const intl = useIntl();
  const {
    className,
    rootClassName,
    id,
    isOpen = false,
    onCloseModal,
    onManageDisableScrolling,
    onDisputeOrder,
    focusElementId,
    disputeSubmitted = false,
    disputeInProgress = false,
    disputeError,
    orderId,
  } = props;
  const classes = classNames(rootClassName || css.root, className);

  return (
    <Modal
      id={id}
      containerClassName={classes}
      contentClassName={css.modalContent}
      isOpen={isOpen}
      onClose={onCloseModal}
      onManageDisableScrolling={onManageDisableScrolling}
      focusElementId={focusElementId}
      usePortal
      closeButtonMessage={intl.formatMessage({ id: 'DisputeModal.close' })}
    >
      <IconDisputeOrder className={css.modalIcon} />
      {disputeSubmitted ? (
        <DisputeSentInfo />
      ) : (
        <DisputeInfo
          orderId={orderId}
          onDisputeOrder={onDisputeOrder}
          disputeSubmitted={disputeSubmitted}
          disputeInProgress={disputeInProgress}
          disputeError={disputeError}
          intl={intl}
        />
      )}
    </Modal>
  );
};

export default DisputeModal;
