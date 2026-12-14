import React from 'react';

import { FormattedMessage } from '../../../util/reactIntl';
import { orderNumberOf } from '../../../util/capeswapInsurance';
import configHeroDrop from '../../../config/configHeroDrop';

/**
 * User friction #47: the dispute form can't take photos, and the order page said "email us the
 * photos" with no address. This says where to send them and which order number to give.
 *
 * @param {Object} props
 * @param {string} props.messageId the sentence, with {email} and {number}
 * @param {string?} props.orderId the order's ID; without it the sentence has no number
 * @param {string?} props.linkClassName
 * @returns {JSX.Element}
 */
const PhotosByEmail = props => {
  const { messageId, orderId, linkClassName } = props;
  const email = configHeroDrop.supportEmail;
  const number = orderNumberOf(orderId);
  const subject = number ? `?subject=${encodeURIComponent(`Order ${number}`)}` : '';
  return (
    <FormattedMessage
      id={messageId}
      values={{
        email: (
          <a className={linkClassName} href={`mailto:${email}${subject}`}>
            {email}
          </a>
        ),
        number: <span translate="no">{number || ''}</span>,
        hasNumber: number ? 'yes' : 'no',
      }}
    />
  );
};

export default PhotosByEmail;
