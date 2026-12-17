// HeroDrop card fields: Stripe's three separate secure fields (card number, expiry date and
// security code) in place of the template's one combined card box.
//
// This file never reads, keeps or sends card details. Stripe draws each field inside its own
// secure frame. The page is only told whether a field is filled in correctly, never what was
// typed. The card details go from those frames straight to Stripe.
//
// Used by the checkout form and by the "Payment methods" form in the account settings.

// The typed text lives inside Stripe's frames, where the site's style files cannot reach.
// So its look is handed to Stripe here. Keep these in step with herodrop-kit/DESIGN.md.
const INK = '#16141C'; // --hd-ink: the typed text
const PLACEHOLDER = '#6B6676'; // --hd-text-4: the gray example text of every HeroDrop field
const FAIL = '#E7000B'; // --colorFail: the card icon when the number is wrong

// The font is loaded inside Stripe's frames from the same address the template has always used.
const stripeElementsOptions = {
  fonts: [
    {
      cssSrc: 'https://fonts.googleapis.com/css?family=Inter',
    },
  ],
};

// 24px of line height plus the 11px of space above and below that the box adds makes a field
// 48px tall, like every other HeroDrop field. 16px text also stops phones from zooming in.
const cardFieldStyle = {
  base: {
    fontFamily: 'Inter, system-ui, -apple-system, "Segoe UI", sans-serif',
    fontSize: '16px',
    fontSmoothing: 'antialiased',
    lineHeight: '24px',
    color: INK,
    '::placeholder': {
      color: PLACEHOLDER,
    },
  },
  // A wrong value keeps its ink text. The red border and the message under the box say what
  // is wrong.
  invalid: {
    color: INK,
    iconColor: FAIL,
  },
};

// The three fields, in the order they are shown. "key" is the name the page uses for a field,
// "type" is Stripe's name for it. Stripe draws the card brand icon inside the number field.
const FIELDS = [
  { key: 'number', type: 'cardNumber', options: { showIcon: true } },
  { key: 'expiry', type: 'cardExpiry', options: {} },
  { key: 'cvc', type: 'cardCvc', options: {} },
];

// The mark on a box while the cursor is in its field. The style file of the StripeCardFields
// component uses the same name.
const FOCUSED_ATTRIBUTE = 'data-card-field-focused';

/**
 * The page's names of the three fields: 'number', 'expiry' and 'cvc'.
 */
export const CARD_FIELD_KEYS = FIELDS.map(field => field.key);

/**
 * "Nothing is wrong": one empty slot per field.
 *
 * @returns {{ number: null, expiry: null, cvc: null }}
 */
export const noCardErrors = () => ({ number: null, expiry: null, cvc: null });

/**
 * Create Stripe's three card fields.
 *
 * The page marks where each field goes with an element that has the attribute
 * data-card-field="number", "expiry" or "cvc". See the StripeCardFields component.
 *
 * @param {Object} stripe the page's Stripe object: window.Stripe(publishableKey)
 * @param {Function} onChange called each time a field changes, with
 *   { complete, errors }: "complete" is true when all three fields are filled in correctly,
 *   "errors" holds Stripe's error object (or null) for each of 'number', 'expiry' and 'cvc',
 *   "filled" holds true or false for each of them
 * @returns {{ cardNumber: Object, mount: Function, unmount: Function, focus: Function }}
 *   cardNumber: the card number field. It stands for the whole card when a payment is
 *   confirmed: Stripe reads the expiry date and security code from the two fields made with it.
 *   mount(root): put the fields into the marked places inside "root".
 *   unmount(): take the fields off the page again.
 *   focus(key): put the cursor in one of the fields ('number', 'expiry' or 'cvc').
 */
export const createCardFields = (stripe, onChange) => {
  const elements = stripe.elements(stripeElementsOptions);
  const status = {};
  let clickTargets = [];

  const summary = () => ({
    complete: FIELDS.every(({ key }) => status[key].complete),
    errors: FIELDS.reduce((errors, { key }) => ({ ...errors, [key]: status[key].error }), {}),
    // CapeSwap faster checkout: which of the three fields are filled in correctly, so the page
    // can say which one is still needed
    filled: FIELDS.reduce((filled, { key }) => ({ ...filled, [key]: status[key].complete }), {}),
  });

  const fields = FIELDS.map(({ key, type, options }) => {
    status[key] = { complete: false, error: null };
    const element = elements.create(type, { style: cardFieldStyle, ...options });
    const handleChange = event => {
      status[key] = { complete: !!event?.complete, error: event?.error || null };
      onChange(summary());
    };
    element.addEventListener('change', handleChange);
    return { key, element, handleChange };
  });

  // What mount() added to the boxes around the fields, so unmount() can take it away again
  const removeClickTargets = () => {
    clickTargets.forEach(({ box, element, handleClick, handleFocus, handleBlur }) => {
      box.removeEventListener('click', handleClick);
      box.removeAttribute(FOCUSED_ATTRIBUTE);
      element.removeEventListener('focus', handleFocus);
      element.removeEventListener('blur', handleBlur);
    });
    clickTargets = [];
  };

  return {
    cardNumber: fields[0].element,

    mount: root => {
      if (!root) {
        return;
      }
      removeClickTargets();
      fields.forEach(({ key, element }) => {
        const place = root.querySelector(`[data-card-field="${key}"]`);
        if (!place) {
          return;
        }
        element.mount(place);

        const box = place.parentElement;
        if (box && box !== root) {
          // A click on the box's own edge, next to Stripe's frame, also puts the cursor in
          // the field
          const handleClick = event => {
            if (event.target === box && typeof element.focus === 'function') {
              element.focus();
            }
          };
          // Stripe says when the cursor enters and leaves its frame. The box is marked while
          // the cursor is inside, and the style file draws the selected border from that mark.
          const handleFocus = () => box.setAttribute(FOCUSED_ATTRIBUTE, 'true');
          const handleBlur = () => box.removeAttribute(FOCUSED_ATTRIBUTE);

          box.addEventListener('click', handleClick);
          element.addEventListener('focus', handleFocus);
          element.addEventListener('blur', handleBlur);
          clickTargets.push({ box, element, handleClick, handleFocus, handleBlur });
        }
      });
    },

    focus: key => {
      const field = fields.find(f => f.key === key);
      if (field && typeof field.element.focus === 'function') {
        field.element.focus();
      }
    },

    unmount: () => {
      removeClickTargets();
      fields.forEach(({ element, handleChange }) => {
        element.removeEventListener('change', handleChange);
        element.unmount();
      });
    },
  };
};
