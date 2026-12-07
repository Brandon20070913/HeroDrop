import React from 'react';
import classNames from 'classnames';

import css from './CapeSwapOneTap.module.css';

/**
 * CapeSwap AI one-tap features: small shared pieces, so every feature looks the same
 * (DESIGN.md): a card, pill buttons, removable chips, the "AI" label and a status line.
 */

/**
 * A white card (or a cream or gray tile) with a title and an intro.
 */
export const OneTapCard = props => {
  const {
    title,
    intro,
    headExtra,
    tone = 'white',
    as: Tag = 'section',
    className,
    titleAs: TitleTag = 'h2',
    children,
    ...rest
  } = props;
  const classes = classNames(
    css.card,
    { [css.cream]: tone === 'cream', [css.tile]: tone === 'tile' },
    className
  );
  return (
    <Tag className={classes} {...rest}>
      {title || headExtra ? (
        <div className={css.cardHead}>
          {title ? <TitleTag className={css.cardTitle}>{title}</TitleTag> : <span />}
          {headExtra}
        </div>
      ) : null}
      {intro ? <p className={css.cardIntro}>{intro}</p> : null}
      {children ? <div className={title || intro ? css.cardBody : null}>{children}</div> : null}
    </Tag>
  );
};

/**
 * A pill button: 'primary' (red), 'secondary' (white with an ink border) or 'quiet' (gray).
 */
export const PillButton = props => {
  const { variant = 'primary', small = false, selected = false, className, ...rest } = props;
  const classes = classNames(
    css.pill,
    {
      [css.primary]: variant === 'primary',
      [css.secondary]: variant === 'secondary',
      [css.quiet]: variant === 'quiet' && !selected,
      [css.quietSelected]: variant === 'quiet' && selected,
      [css.small]: small,
    },
    className
  );
  // eslint-disable-next-line react/button-has-type
  return <button type="button" className={classes} {...rest} />;
};

/**
 * A blue text button that looks like a link.
 */
export const LinkButton = ({ className, ...rest }) => (
  // eslint-disable-next-line react/button-has-type
  <button type="button" className={classNames(css.linkButton, className)} {...rest} />
);

/**
 * A row of buttons that wraps on a narrow screen.
 */
export const Actions = ({ className, children }) => (
  <div className={classNames(css.actions, className)}>{children}</div>
);

/**
 * Removable chips: [{ key, label, removeLabel, onRemove }]
 */
export const Chips = ({ chips, className, ariaLabel }) => (
  <ul className={classNames(css.chips, className)} aria-label={ariaLabel}>
    {chips.map(chip => (
      <li key={chip.key} className={css.chip}>
        <span>{chip.label}</span>
        {chip.onRemove ? (
          <button
            type="button"
            className={css.chipRemove}
            onClick={chip.onRemove}
            aria-label={chip.removeLabel}
          >
            ×
          </button>
        ) : (
          <span style={{ width: 10 }} />
        )}
      </li>
    ))}
  </ul>
);

/**
 * The small label on everything the AI wrote, e.g. "AI suggestion".
 */
export const AiLabel = ({ children, className }) => (
  <span className={classNames(css.aiLabel, className)}>{children}</span>
);

/**
 * A line of status: plain, or an error (bold ink, never red text).
 */
export const StatusLine = ({ error = false, children, className, role }) => (
  <p
    className={classNames(css.status, { [css.statusError]: error }, className)}
    role={role || (error ? 'alert' : 'status')}
  >
    {children}
  </p>
);

/**
 * A row of quiet pills that work as radio buttons.
 *
 * @param {Object} props
 * @param {string} props.legend the question
 * @param {Array<{ value, label }>} props.options
 * @param {string} props.value the chosen value
 * @param {Function} props.onChange (value) => void
 */
export const ChoicePills = ({ legend, options, value, onChange, name }) => (
  <fieldset className={css.choiceGroup}>
    <legend className={css.choiceLegend}>{legend}</legend>
    <div className={css.choices} role="radiogroup" aria-label={legend}>
      {options.map(option => (
        <PillButton
          key={option.value}
          variant="quiet"
          small
          selected={value === option.value}
          role="radio"
          aria-checked={value === option.value}
          name={name}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </PillButton>
      ))}
    </div>
  </fieldset>
);

export const styles = css;
