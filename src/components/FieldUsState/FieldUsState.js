import React, { useEffect } from 'react';
import { useField, useForm } from 'react-final-form';

import { US_STATES, usStateCodeOf } from '../../util/capeswapUsStates';

import FieldSelect from '../FieldSelect/FieldSelect';

// Shows the state that is in the form, written either way ("CA" or "California")
const formatState = value => usStateCodeOf(value) || '';

/**
 * CapeSwap: the US state dropdown of every address form (checkout's shipping and billing
 * address, Account settings > Addresses). One dropdown with one list (util/capeswapUsStates.js),
 * so the forms can't drift apart.
 *
 * A state can come into the form written as its code ("CA") or its full name ("California",
 * any capitals, extra spaces): from browser autofill, or from an address saved before the
 * dropdown. The dropdown shows the right state either way, and the form keeps the code.
 *
 * No CSS of its own (a CSS module shared by two pages breaks the production build): the
 * dropdown looks like FieldSelect, and className comes from the page.
 *
 * @component
 * @param {Object} props
 * @param {string} props.id
 * @param {string} props.name the form field ("recipientState", "state")
 * @param {string} props.label
 * @param {string} props.placeholder the first, empty choice ("Choose a state")
 * @param {string?} props.requiredMessage the message while no state is picked; without it the
 *   field may stay empty
 * @param {string?} props.autoComplete e.g. "shipping address-level1"
 * @param {string?} props.className
 * @param {boolean?} props.disabled
 * @returns {JSX.Element}
 */
const FieldUsState = props => {
  const { name, placeholder, requiredMessage, ...rest } = props;
  const form = useForm();
  const { input } = useField(name, { subscription: { value: true } });
  const value = input.value;

  // "California" (or " ca ") in the form becomes "CA"
  useEffect(() => {
    const code = usStateCodeOf(value);
    if (code && code !== value) {
      form.change(name, code);
    }
  }, [value, name, form]);

  const validate = requiredMessage
    ? stateValue => (usStateCodeOf(stateValue) ? undefined : requiredMessage)
    : undefined;

  return (
    <FieldSelect name={name} format={formatState} validate={validate} {...rest}>
      <option value="" disabled>
        {placeholder}
      </option>
      {US_STATES.map(state => (
        <option key={state.code} value={state.code}>
          {state.name}
        </option>
      ))}
    </FieldSelect>
  );
};

export default FieldUsState;
