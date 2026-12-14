import React, { useRef } from 'react';
import classNames from 'classnames';
import { ARRAY_ERROR } from 'final-form';
import { useForm, useFormState } from 'react-final-form';

import { FormattedMessage } from '../../util/reactIntl';

import css from './MissingFieldsNote.module.css';

/**
 * The names of the fields that still have an error, spelled the way final-form spells field
 * names: "title", "pub_brand", "contents[0]", "address.city".
 *
 * @param {Object|Array} errors final-form's errors object
 * @param {string} [prefix] the name of the parent field, for nested errors
 * @returns {Array<string>} field names
 */
export const errorFieldNames = (errors, prefix = '') => {
  if (!errors || typeof errors !== 'object') {
    return [];
  }
  const names = Object.keys(errors).flatMap(key => {
    const value = errors[key];
    if (value == null || value === false || value === '') {
      return [];
    }
    const name =
      key === ARRAY_ERROR
        ? prefix
        : Array.isArray(errors)
        ? `${prefix}[${key}]`
        : prefix
        ? `${prefix}.${key}`
        : key;
    if (typeof value === 'object' && !React.isValidElement(value)) {
      const inner = errorFieldNames(value, name);
      return inner.length > 0 ? inner : [name];
    }
    return [name];
  });
  return [...new Set(names)].filter(Boolean);
};

const isOnScreen = el => el.type !== 'hidden' && el.getClientRects().length > 0;

const belongsTo = (fieldName, names) =>
  names.some(
    n => fieldName === n || fieldName.startsWith(`${n}.`) || fieldName.startsWith(`${n}[`)
  );

// The first field in the form, top to bottom, that still has an error.
const firstFieldWithError = (formEl, names) => {
  if (!formEl) {
    return null;
  }
  const fields = Array.from(formEl.querySelectorAll('input[name], select[name], textarea[name]'));
  const withError = fields.filter(el => belongsTo(el.name, names));
  return withError.find(isOnScreen) || withError[0] || null;
};

/**
 * A short line under a form's greyed-out button (user friction #43): how many fields still need
 * the person's attention, and a "Show me" button that shows each field's own message and jumps
 * to the first one. It never sends the form.
 *
 * Draw it inside a react-final-form form.
 *
 * @component
 * @param {Object} props
 * @param {boolean} [props.show] false hides the line, e.g. while the form is saving
 * @param {boolean} [props.afterStart] wait until the person has typed in or left a field, for
 *   forms that are plainly empty at first (sign-up)
 * @param {string} [props.className] extra class for the line
 * @returns {JSX.Element|null}
 */
const MissingFieldsNote = props => {
  const { show = true, afterStart = false, className } = props;
  const form = useForm();
  const { errors, hasValidationErrors, dirty, touched } = useFormState({
    subscription: { errors: true, hasValidationErrors: true, dirty: true, touched: true },
  });
  const ref = useRef(null);

  const names = errorFieldNames(errors);
  const started = dirty || Object.values(touched || {}).some(Boolean);
  if (!show || !hasValidationErrors || names.length === 0 || (afterStart && !started)) {
    return null;
  }

  const showMe = () => {
    // Marking a field as touched is what makes its own error message appear.
    form.batch(() => {
      form.getRegisteredFields().forEach(name => {
        form.focus(name);
        form.blur(name);
      });
    });
    const jump = () => {
      const formEl = ref.current ? ref.current.closest('form') : null;
      const target = firstFieldWithError(formEl, errorFieldNames(form.getState().errors));
      if (!target) {
        return;
      }
      const onScreen = isOnScreen(target);
      const scrollTo = onScreen ? target : target.parentElement;
      if (scrollTo && scrollTo.scrollIntoView) {
        scrollTo.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
      if (onScreen && target.focus) {
        target.focus({ preventScroll: true });
      }
    };
    // Wait for the messages to be drawn first, so the page doesn't move after the jump.
    if (typeof window !== 'undefined' && window.requestAnimationFrame) {
      window.requestAnimationFrame(jump);
    } else {
      jump();
    }
  };

  return (
    <p ref={ref} className={classNames(css.root, className)} aria-live="polite">
      <FormattedMessage id="MissingFieldsNote.text" values={{ count: names.length }} />{' '}
      <button type="button" className={css.showMe} onClick={showMe}>
        <FormattedMessage id="MissingFieldsNote.showMe" />
      </button>
    </p>
  );
};

export default MissingFieldsNote;
