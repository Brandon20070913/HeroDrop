import React from 'react';
import classNames from 'classnames';

import { FormattedMessage } from '../../util/reactIntl';
import { useFirst } from '../../util/capeswapFirsts';
import { showsRepairLink } from '../../util/capeswapRepair';
import NamedLink from '../NamedLink/NamedLink';

import css from './CapeSwapFirsts.module.css';

/**
 * CapeSwap Repair Desk (20): "Something broke later? Fix it instead", to /repair.
 *
 * - RepairLink: on the claim form (with a note that it doesn't change the claim or refund).
 * - ListingRepairLink: on a listing with box flaws or a condition below Like new.
 *
 * Nothing shows while the feature is switched off.
 *
 * @component
 * @param {Object} props
 * @param {boolean?} props.withRefundNote adds "A repair is an extra option..."
 * @param {string?} props.className
 * @returns {JSX.Element|null}
 */
export const RepairLink = props => {
  const { withRefundNote = false, className } = props;
  const isOn = useFirst('repairDesk');
  if (!isOn) {
    return null;
  }
  return (
    <p className={classNames(css.repairLine, className)}>
      <NamedLink className={css.repairLink} name="RepairPage">
        <FormattedMessage id="HeroDrop.firsts.repair.link" />
      </NamedLink>
      {withRefundNote ? (
        <>
          {' '}
          <span className={css.repairNote}>
            <FormattedMessage id="HeroDrop.firsts.repair.claimNote" />
          </span>
        </>
      ) : null}
    </p>
  );
};

/**
 * @component
 * @param {Object} props
 * @param {Object} props.listing
 * @returns {JSX.Element|null}
 */
export const ListingRepairLink = props => {
  const { listing } = props;
  const isOn = useFirst('repairDesk');
  if (!isOn || !showsRepairLink(listing)) {
    return null;
  }
  return <RepairLink />;
};

export default RepairLink;
