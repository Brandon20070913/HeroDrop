import React from 'react';
import classNames from 'classnames';

import css from './SortByPills.module.css';

/**
 * HeroDrop: the sort options as a row of pills. The selected one is ink with white text.
 *
 * Which options there are, and when one can be picked, is decided in SortBy.js (the template's
 * own rules). An option that cannot be picked right now is shown faded and cannot be pressed.
 * The one exception is "Relevance": it only means something with a keyword search, so it is
 * left out of the row until then.
 *
 * @component
 * @param {Object} props
 * @param {string?} props.className add more style rules in addition to components own css.root
 * @param {string?} props.rootClassName overwrite components own css.root
 * @param {string} props.urlParam the name of the sort parameter in the page address
 * @param {string} props.label the words in front of the pills ("Sort by")
 * @param {string?} props.labelId id for the label element
 * @param {Array<{ key: string, label: string, disabled: boolean }>} props.options
 * @param {string?} props.initialValue the key of the selected option
 * @param {string?} props.relevanceKey the key of the "Relevance" option
 * @param {Function} props.onSelect called with (urlParam, optionKey)
 * @returns {JSX.Element} the sort pills
 */
const SortByPills = props => {
  const {
    rootClassName,
    className,
    urlParam,
    label,
    labelId = 'sort-by-pills',
    options = [],
    initialValue,
    relevanceKey,
    onSelect,
  } = props;

  const classes = classNames(rootClassName || css.root, className);
  const shownOptions = options.filter(
    option => !(option.key === relevanceKey && option.disabled && option.key !== initialValue)
  );

  return (
    <div className={classes} role="group" aria-labelledby={labelId}>
      <span id={labelId} className={css.label}>
        {label}
      </span>
      {shownOptions.map(option => {
        const selected = initialValue === option.key;
        return (
          <button
            key={option.key}
            type="button"
            className={classNames(css.pill, { [css.pillSelected]: selected })}
            aria-pressed={selected}
            disabled={option.disabled}
            onClick={() => (selected ? null : onSelect(urlParam, option.key))}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
};

export default SortByPills;
