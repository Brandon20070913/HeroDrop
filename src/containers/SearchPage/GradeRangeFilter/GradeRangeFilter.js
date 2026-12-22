import React, { useEffect, useRef, useState } from 'react';
import classNames from 'classnames';

import { useIntl } from '../../../util/reactIntl';
import { gradeRangeIn, gradeText, gradeTimes10OfText } from '../../../util/capeswapSearchFilters';

import { RangeSlider } from '../../../components';

import FilterPlain from '../FilterPlain/FilterPlain';

// The same boxes and slider as the template's whole-number range
import css from '../IntegerRangeFilter/IntegerRangeFilter.module.css';

// The search runs once the visitor stops typing or dragging
const TYPING_MS = 700;
const DRAGGING_MS = 400;

const textsOf = range => ({ min: gradeText(range.min), max: gradeText(range.max) });

/**
 * CapeSwap search filters (RR-12): a grade range, from lowest to highest. People see and type
 * grades as they are written on the slab (9.8); the page's address and Sharetribe's search have
 * them times 10 (98), because that search takes whole numbers only.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {string?} props.className
 * @param {string} props.name
 * @param {string} props.label
 * @param {{ min: number, max: number }} props.limits the lowest and highest grade, times 10
 * @param {Array<string>} props.queryParamNames
 * @param {Object} props.initialValues { [queryParamName]: "96,98" }
 * @param {Function} props.onSubmit gets { [queryParamName]: "96,98" or null }
 * @param {Function} props.getAriaLabel
 * @returns {JSX.Element}
 */
const GradeRangeFilter = props => {
  const {
    id,
    className,
    name,
    label,
    limits,
    queryParamNames,
    initialValues,
    onSubmit,
    getAriaLabel,
    showAsPopup,
    ...rest
  } = props;
  const intl = useIntl();
  const param = queryParamNames[0];
  const picked = gradeRangeIn(initialValues?.[param], limits);
  const start = picked || limits;

  const [range, setRange] = useState(start);
  const [texts, setTexts] = useState(textsOf(start));
  // The page's address changed (a click elsewhere, the back button): start again from it
  useEffect(() => {
    setRange(start);
    setTexts(textsOf(start));
  }, [start.min, start.max]); // eslint-disable-line react-hooks/exhaustive-deps

  const search = next => {
    const isAll = !next || (next.min === limits.min && next.max === limits.max);
    const value = isAll ? null : `${next.min},${next.max}`;
    if (value !== (picked ? `${picked.min},${picked.max}` : null)) {
      onSubmit({ [param]: value });
    }
  };
  // Only the newest search runs, with the page's filters as they are by then
  const latestSearch = useRef(search);
  latestSearch.current = search;
  const timer = useRef(null);
  const searchSoon = (next, ms) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => latestSearch.current(next), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  const isInLimits = value => value != null && value >= limits.min && value <= limits.max;

  const handleType = side => event => {
    const text = event.target.value;
    const value = gradeTimes10OfText(text);
    const next = { ...range, [side]: value };
    clearTimeout(timer.current);
    setTexts({ ...texts, [side]: text });
    if (isInLimits(value) && next.min <= next.max) {
      setRange(next);
      searchSoon(next, TYPING_MS);
    }
  };

  // Leaving a box, or Enter: what isn't a grade goes back to the end of the scale. A lowest
  // grade above the highest one (or the other way round) moves the other end out of the way.
  const finish = side => () => {
    const typed = gradeTimes10OfText(texts[side]);
    const value = typed == null ? limits[side] : Math.min(limits.max, Math.max(limits.min, typed));
    const next = { ...range, [side]: value };
    if (next.min > next.max) {
      const other = side === 'min' ? 'max' : 'min';
      next[other] = limits[other];
    }
    clearTimeout(timer.current);
    setRange(next);
    setTexts(textsOf(next));
    search(next);
  };

  const handleSlide = ([min, max]) => {
    const next = { min, max };
    setRange(next);
    setTexts(textsOf(next));
    searchSoon(next, DRAGGING_MS);
  };

  const handleClear = () => {
    clearTimeout(timer.current);
    search(null);
  };

  const spoken = side =>
    intl.formatMessage({ id: `HeroDrop.filters.grade.${side}` }, { grade: texts[side] });
  const box = side => {
    const value = gradeTimes10OfText(texts[side]);
    const isWrong = !isInLimits(value) || (side === 'min' ? value > range.max : value < range.min);
    return (
      <input
        id={`${id}.${side}`}
        className={classNames(side === 'min' ? css.minValue : css.maxValue, css.valueInSidebar, {
          [css.invalidInput]: isWrong,
        })}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        name={`${name}_${side}`}
        placeholder={gradeText(limits[side])}
        value={texts[side]}
        onChange={handleType(side)}
        onBlur={finish(side)}
        onKeyDown={event => {
          if (event.key === 'Enter') {
            event.preventDefault();
            finish(side)();
          }
        }}
        aria-invalid={isWrong}
        aria-label={intl.formatMessage({ id: `HeroDrop.filters.grade.${side}Label` })}
      />
    );
  };

  const pickedText = picked
    ? intl.formatMessage(
        { id: 'HeroDrop.filters.grade.range' },
        { min: gradeText(picked.min), max: gradeText(picked.max) }
      )
    : '';
  // The slider needs its handles on its own scale, also right after the scale changed
  const onScale = value => Math.min(limits.max, Math.max(limits.min, value));

  return (
    <FilterPlain
      className={className}
      label={label}
      ariaLabel={getAriaLabel(label, pickedText)}
      labelSelection={pickedText || null}
      labelSelectionSeparator=":"
      isSelected={!!picked}
      id={`${id}.plain`}
      liveEdit
      onClear={handleClear}
      onSubmit={() => {}}
      initialValues={{}}
      {...rest}
    >
      <div className={css.formWrapper}>
        <div className={classNames(css.contentWrapper, css.contentWrapperSidebar)}>
          <div className={css.inputsWrapper}>
            {box('min')}
            <span className={css.valueSeparator}>-</span>
            {box('max')}
          </div>
        </div>
        <div className={css.sliderWrapper}>
          <RangeSlider
            min={limits.min}
            max={limits.max}
            step={1}
            handles={[onScale(range.min), onScale(range.max)]}
            ariaLabels={[spoken('min'), spoken('max')]}
            onChange={handleSlide}
          />
        </div>
      </div>
    </FilterPlain>
  );
};

export default GradeRangeFilter;
