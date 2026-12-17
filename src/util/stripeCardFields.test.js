import '@testing-library/jest-dom';

import { createCardFields, noCardErrors, CARD_FIELD_KEYS } from './stripeCardFields';
import { fakeStripe } from './testStripe';

// The places the StripeCardFields component draws: a box around each marked place
const drawPlaces = (keys = ['number', 'expiry', 'cvc']) => {
  const root = document.createElement('div');
  keys.forEach(key => {
    const box = document.createElement('div');
    box.setAttribute('data-testid', `box-${key}`);
    const place = document.createElement('div');
    place.setAttribute('data-card-field', key);
    box.appendChild(place);
    root.appendChild(box);
  });
  const boxOf = key => root.querySelector(`[data-testid="box-${key}"]`);
  const placeOf = key => root.querySelector(`[data-card-field="${key}"]`);
  return { root, boxOf, placeOf };
};

describe('stripeCardFields', () => {
  describe('noCardErrors() and CARD_FIELD_KEYS', () => {
    it('name the three fields and start with nothing wrong', () => {
      expect(CARD_FIELD_KEYS).toEqual(['number', 'expiry', 'cvc']);
      expect(noCardErrors()).toEqual({ number: null, expiry: null, cvc: null });
    });

    it('give a fresh object each time', () => {
      expect(noCardErrors()).not.toBe(noCardErrors());
    });
  });

  describe('createCardFields()', () => {
    it('asks Stripe for its own three fields: card number, expiry date and security code', () => {
      const stripe = fakeStripe();
      createCardFields(stripe, jest.fn());

      expect(stripe.elements).toHaveBeenCalledTimes(1);
      expect(stripe.created.map(element => element.type)).toEqual([
        'cardNumber',
        'cardExpiry',
        'cardCvc',
      ]);
    });

    it('asks Stripe to draw the card brand icon in the number field', () => {
      const stripe = fakeStripe();
      createCardFields(stripe, jest.fn());

      const [number, expiry, cvc] = stripe.created;
      expect(number.options.showIcon).toBe(true);
      expect(expiry.options.showIcon).toBeUndefined();
      expect(cvc.options.showIcon).toBeUndefined();
    });

    it('gives every field the same text look', () => {
      const stripe = fakeStripe();
      createCardFields(stripe, jest.fn());

      const [number, expiry, cvc] = stripe.created;
      expect(number.options.style.base.fontSize).toBe('16px');
      expect(number.options.style.base.lineHeight).toBe('24px');
      expect(expiry.options.style).toBe(number.options.style);
      expect(cvc.options.style).toBe(number.options.style);
    });

    it('hands back the card number field, which stands for the whole card when paying', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());

      expect(cardFields.cardNumber).toBe(stripe.created[0]);
    });

    it('says the card is complete only when all three fields are complete', () => {
      const stripe = fakeStripe();
      const onChange = jest.fn();
      createCardFields(stripe, onChange);
      const [number, expiry, cvc] = stripe.created;

      // "filled" (CapeSwap faster checkout) says which of the three are filled in correctly
      number.report('change', { complete: true });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: noCardErrors(),
        filled: { number: true, expiry: false, cvc: false },
      });

      expiry.report('change', { complete: true });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: noCardErrors(),
        filled: { number: true, expiry: true, cvc: false },
      });

      cvc.report('change', { complete: true });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: true,
        errors: noCardErrors(),
        filled: { number: true, expiry: true, cvc: true },
      });

      // One field is emptied again
      expiry.report('change', { complete: false });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: noCardErrors(),
        filled: { number: true, expiry: false, cvc: true },
      });
    });

    it("keeps each field's error apart, and clears it when the field is fixed", () => {
      const stripe = fakeStripe();
      const onChange = jest.fn();
      createCardFields(stripe, onChange);
      const [number, expiry] = stripe.created;

      const numberError = { code: 'incomplete_number', message: 'Your card number is incomplete.' };
      const expiryError = { code: 'incomplete_expiry', message: 'Your date is incomplete.' };

      number.report('change', { complete: false, error: numberError });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: { number: numberError, expiry: null, cvc: null },
        filled: { number: false, expiry: false, cvc: false },
      });

      expiry.report('change', { complete: false, error: expiryError });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: { number: numberError, expiry: expiryError, cvc: null },
        filled: { number: false, expiry: false, cvc: false },
      });

      number.report('change', { complete: true });
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: { number: null, expiry: expiryError, cvc: null },
        filled: { number: true, expiry: false, cvc: false },
      });
    });

    it('passes on only "complete", "errors" and "filled", nothing else Stripe says about the card', () => {
      const stripe = fakeStripe();
      const onChange = jest.fn();
      createCardFields(stripe, onChange);

      stripe.created[0].report('change', {
        complete: true,
        brand: 'visa',
        value: { postalCode: '94105' },
        elementType: 'cardNumber',
      });

      const summary = onChange.mock.calls[0][0];
      expect(Object.keys(summary).sort()).toEqual(['complete', 'errors', 'filled']);
      expect(Object.keys(summary.errors).sort()).toEqual(['cvc', 'expiry', 'number']);
      // "filled" is only yes or no for each field
      expect(summary.filled).toEqual({ number: true, expiry: false, cvc: false });
      expect(JSON.stringify(summary)).not.toMatch(/visa|94105/);
    });

    it('copes with an empty report from Stripe', () => {
      const stripe = fakeStripe();
      const onChange = jest.fn();
      createCardFields(stripe, onChange);

      stripe.created[2].report('change', undefined);
      expect(onChange).toHaveBeenLastCalledWith({
        complete: false,
        errors: noCardErrors(),
        filled: { number: false, expiry: false, cvc: false },
      });
    });
  });

  describe('mount()', () => {
    it('puts each field into its marked place', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());
      const { root, placeOf } = drawPlaces();

      cardFields.mount(root);

      const [number, expiry, cvc] = stripe.created;
      expect(number.mount).toHaveBeenCalledWith(placeOf('number'));
      expect(expiry.mount).toHaveBeenCalledWith(placeOf('expiry'));
      expect(cvc.mount).toHaveBeenCalledWith(placeOf('cvc'));
    });

    it('does nothing when there is no place to put the fields', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());

      expect(() => cardFields.mount(null)).not.toThrow();
      stripe.created.forEach(element => expect(element.mount).not.toHaveBeenCalled());
    });

    it('skips a field whose place is missing', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());
      const { root } = drawPlaces(['number', 'cvc']);

      cardFields.mount(root);

      const [number, expiry, cvc] = stripe.created;
      expect(number.mount).toHaveBeenCalledTimes(1);
      expect(expiry.mount).not.toHaveBeenCalled();
      expect(cvc.mount).toHaveBeenCalledTimes(1);
    });

    it('marks a box while the cursor is in its field, and only that box', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());
      const { root, boxOf } = drawPlaces();
      cardFields.mount(root);
      const [number, expiry] = stripe.created;

      number.report('focus');
      expect(boxOf('number')).toHaveAttribute('data-card-field-focused');
      expect(boxOf('expiry')).not.toHaveAttribute('data-card-field-focused');

      number.report('blur');
      expiry.report('focus');
      expect(boxOf('number')).not.toHaveAttribute('data-card-field-focused');
      expect(boxOf('expiry')).toHaveAttribute('data-card-field-focused');
    });

    it("puts the cursor in the field when the box's own edge is clicked", () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());
      const { root, boxOf, placeOf } = drawPlaces();
      cardFields.mount(root);
      const [number, expiry] = stripe.created;

      boxOf('expiry').click();
      expect(expiry.focus).toHaveBeenCalledTimes(1);
      expect(number.focus).not.toHaveBeenCalled();

      // A click that lands inside the field itself is Stripe's to handle
      placeOf('expiry').click();
      expect(expiry.focus).toHaveBeenCalledTimes(1);
    });

    it('does not fail on a click when the field cannot be focused from outside', () => {
      const stripe = fakeStripe({ withFocus: false });
      const cardFields = createCardFields(stripe, jest.fn());
      const { root, boxOf } = drawPlaces();
      cardFields.mount(root);

      expect(() => boxOf('number').click()).not.toThrow();
    });

    it('does not add its click and cursor handling twice when called again', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());
      const { root, boxOf } = drawPlaces();

      cardFields.mount(root);
      cardFields.mount(root);

      const [number] = stripe.created;
      expect(number.listenerCount('focus')).toBe(1);
      expect(number.listenerCount('blur')).toBe(1);

      boxOf('number').click();
      expect(number.focus).toHaveBeenCalledTimes(1);
    });
  });

  describe('unmount()', () => {
    it('takes every field off the page and stops listening to it', () => {
      const stripe = fakeStripe();
      const onChange = jest.fn();
      const cardFields = createCardFields(stripe, onChange);
      const { root, boxOf } = drawPlaces();
      cardFields.mount(root);
      const [number, expiry, cvc] = stripe.created;
      number.report('focus');

      cardFields.unmount();

      [number, expiry, cvc].forEach(element => {
        expect(element.unmount).toHaveBeenCalledTimes(1);
        expect(element.listenerCount('change')).toBe(0);
        expect(element.listenerCount('focus')).toBe(0);
        expect(element.listenerCount('blur')).toBe(0);
      });
      expect(boxOf('number')).not.toHaveAttribute('data-card-field-focused');

      // Nothing reaches the page after that
      number.report('change', { complete: true });
      expect(onChange).not.toHaveBeenCalled();
      boxOf('number').click();
      expect(number.focus).not.toHaveBeenCalled();
    });

    it('works when the fields were never put on the page', () => {
      const stripe = fakeStripe();
      const cardFields = createCardFields(stripe, jest.fn());

      expect(() => cardFields.unmount()).not.toThrow();
    });
  });
});
