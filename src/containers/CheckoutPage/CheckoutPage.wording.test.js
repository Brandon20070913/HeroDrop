// Fix round 3 (Fix 7): checkout says "seller", not "listing owner", and uses US spelling.
// These are new keys on purpose: texts saved in Console win over en.json for the template's
// own keys (StripePaymentForm.messageLabel, StripePaymentForm.saveforLaterUseLegalInfo,
// PaymentMethodsForm.infoText), and Console still has the old words for those.
import en from '../../translations/en.json';

describe('checkout wording', () => {
  it('asks what the seller should know', () => {
    expect(en['HeroDrop.checkout.messageLabel']).toBe(
      'Is there something the seller should know? {messageOptionalText}'
    );
  });

  it('uses US spelling in the card authorization', () => {
    expect(en['HeroDrop.payment.cardAuthorization']).toMatch(/^I authorize /);
  });

  it('has no "listing owner" or "authorise" in any CapeSwap text', () => {
    const ours = Object.entries(en).filter(([key]) => key.startsWith('HeroDrop.'));
    ours.forEach(([, text]) => {
      expect(text).not.toMatch(/listing owner/i);
      expect(text).not.toMatch(/authoris/i);
    });
  });
});
