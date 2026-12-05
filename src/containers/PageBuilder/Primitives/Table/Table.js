import React from 'react';
import classNames from 'classnames';

import { useIntl } from '../../../../util/reactIntl';

import css from './Table.module.css';

/**
 * HeroDrop: a table typed in Console text.
 *
 * The table sits in a box that scrolls sideways when the screen is too narrow for it, so the
 * page itself never scrolls sideways. The box can be reached with the keyboard, so a wide
 * table can be scrolled with the arrow keys too.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {ReactNode} props.children the table's rows
 * @returns {JSX.Element} the table in its scroll box
 */
export const Table = React.forwardRef((props, ref) => {
  const intl = useIntl();
  const { className, rootClassName, children, node, ...otherProps } = props;
  const classes = classNames(rootClassName || css.root, className);

  return (
    <div
      className={classes}
      role="region"
      aria-label={intl.formatMessage({ id: 'HeroDrop.table.label' })}
      tabIndex={0}
    >
      <table className={css.table} ref={ref} {...otherProps}>
        {children}
      </table>
    </div>
  );
});

Table.displayName = 'Table';
