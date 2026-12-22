import React from 'react';
import classNames from 'classnames';

import css from './SwitchFilter.module.css';

/**
 * CapeSwap search filters (RR-12): a filter that is on or off, as one row with a switch. Used
 * for "Accepts offers".
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {string?} props.className
 * @param {string} props.label
 * @param {string} props.onValue the value in the page's address while it is on
 * @param {Array<string>} props.queryParamNames
 * @param {Object} props.initialValues { [queryParamName]: value }
 * @param {Function} props.onSubmit gets { [queryParamName]: value or null }
 * @returns {JSX.Element}
 */
const SwitchFilter = props => {
  const { id, className, label, onValue, queryParamNames, initialValues, onSubmit } = props;
  const param = queryParamNames[0];
  const isOn = `${initialValues?.[param]}` === onValue;
  return (
    <div className={classNames(css.root, className)}>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={isOn}
        className={css.row}
        onClick={() => onSubmit({ [param]: isOn ? null : onValue })}
      >
        <span className={css.label}>{label}</span>
        <span className={css.track} aria-hidden="true">
          <span className={css.thumb} />
        </span>
      </button>
    </div>
  );
};

export default SwitchFilter;
