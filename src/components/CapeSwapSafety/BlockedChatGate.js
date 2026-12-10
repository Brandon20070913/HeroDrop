import React from 'react';

import { FormattedMessage } from '../../util/reactIntl';
import { useBlockLists } from '../../util/capeswapSafety';

import css from './CapeSwapSafety.module.css';

/**
 * CapeSwap Block (22 features, 5), in an order's chat: when one of the two people blocked the
 * other, the box for writing a message is replaced by a short note. Earlier messages and the
 * order itself stay as they are.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.otherUserId the other person in the order
 * @param {ReactNode} props.children the box for writing a message
 * @param {string?} props.className the page's own spacing for the note
 * @returns {JSX.Element}
 */
const BlockedChatGate = props => {
  const { otherUserId, children, className } = props;
  const { hides, blocked } = useBlockLists();
  if (!hides(otherUserId)) {
    return <>{children}</>;
  }
  return (
    <p className={className ? `${css.blockedNote} ${className}` : css.blockedNote} role="status">
      <FormattedMessage
        id={
          blocked.includes(otherUserId)
            ? 'HeroDrop.safety.blocked.chatByYou'
            : 'HeroDrop.safety.blocked.chat'
        }
      />
    </p>
  );
};

export default BlockedChatGate;
