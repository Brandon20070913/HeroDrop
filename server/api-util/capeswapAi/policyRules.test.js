// Fix round 3 (Fix 3): CapeSwap ships within the United States only, so the shipping rules
// "Ask about this item" may use say so, and never mention customs fees.
const { SHIPPING_RULES } = require('./policyRules');

describe('AI shipping rules', () => {
  it('say CapeSwap ships within the United States only', () => {
    expect(SHIPPING_RULES).toContain('CapeSwap ships within the United States only.');
  });

  it('never mention customs fees or international orders', () => {
    expect(SHIPPING_RULES).not.toMatch(/customs/i);
    expect(SHIPPING_RULES).not.toMatch(/international/i);
    expect(SHIPPING_RULES).not.toMatch(/seller's choice/i);
  });
});
