const { consoleFeeProblems, warningText, checkConsoleFees } = require('./capeswapMoneyCheck');
const moneySettings = require('../../src/config/configMoney');

const matching = {
  providerCommission: { percentage: moneySettings.sellerFeePercent },
  customerCommission: { percentage: 0 },
};
const oldConsole = {
  providerCommission: { percentage: 5 },
  customerCommission: { percentage: 5, minimum_amount: 200 },
};

const sdkAnswering = data => ({
  assetsByAlias: jest.fn().mockResolvedValue({
    data: { data: [{ type: 'jsonAsset', attributes: { data } }] },
  }),
});
const quietLog = () => ({ warn: jest.fn(), log: jest.fn() });

describe('the Console fee check', () => {
  it('finds nothing when Console matches configMoney.js', () => {
    expect(consoleFeeProblems(matching)).toEqual([]);
    // An empty customer commission is the same as 0
    expect(consoleFeeProblems({ providerCommission: { percentage: 10 } })).toEqual([]);
    expect(warningText([])).toBe(null);
  });

  it('names every difference with the old Console values', () => {
    const problems = consoleFeeProblems(oldConsole);
    expect(problems).toHaveLength(3);
    expect(problems[0]).toContain('Provider commission is 5%');
    expect(problems[1]).toContain('Customer commission is 5%');
    expect(problems[2]).toContain('minimum is 200 cents');
  });

  it('tells the owner where to go and what to type', () => {
    const text = warningText(consoleFeeProblems(oldConsole));
    expect(text).toContain('Console > Monetization > Commission');
    expect(text).toContain('provider commission 10%, minimum empty; customer commission 0%');
  });

  it('logs one warning when they differ, and a quiet line when they match', async () => {
    const log = quietLog();
    await checkConsoleFees({ sdk: sdkAnswering(oldConsole), log });
    expect(log.warn).toHaveBeenCalledTimes(1);

    const log2 = quietLog();
    await checkConsoleFees({ sdk: sdkAnswering(matching), log: log2 });
    expect(log2.warn).not.toHaveBeenCalled();
    expect(log2.log).toHaveBeenCalledWith('[capeswap-money] {"event":"console-fees-match"}');
  });

  it('never throws when Console cannot be read', async () => {
    const log = quietLog();
    const sdk = { assetsByAlias: jest.fn().mockRejectedValue({ status: 500 }) };
    await expect(checkConsoleFees({ sdk, log })).resolves.toBe(null);
    expect(log.warn).toHaveBeenCalledTimes(1);
  });
});
