import React from 'react';

import { FormattedMessage } from '../../../util/reactIntl';

import css from './OptionCount.module.css';

/**
 * CapeSwap search filters (RR-12): the small gray number after an option of a filter, how many
 * items it finds. Screen readers hear "Marvel, 3 items". Nothing while the count isn't known.
 *
 * @component
 * @param {Object} props
 * @param {number?} props.count
 * @returns {JSX.Element|null}
 */
const OptionCount = ({ count }) =>
  Number.isInteger(count) ? (
    <>
      <span className={css.count} aria-hidden="true">
        {count}
      </span>
      <span className={css.spoken}>
        <FormattedMessage id="HeroDrop.filters.count" values={{ count }} />
      </span>
    </>
  ) : null;

export default OptionCount;
