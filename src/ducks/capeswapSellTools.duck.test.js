import reducer, { sellToolsOf, setSellTools } from './capeswapSellTools.duck';

describe('capeswapSellTools: which listing tools the Sell page may name', () => {
  it('counts both as off until the server has said something', () => {
    expect(sellToolsOf({ capeswapSellTools: reducer(undefined, {}) })).toEqual({
      snap: false,
      import: false,
    });
    expect(sellToolsOf(undefined)).toEqual({ snap: false, import: false });
  });

  it('keeps only the two answers, and only a real yes counts', () => {
    const state = reducer(undefined, setSellTools({ snap: true, import: 'yes', other: true }));
    expect(sellToolsOf({ capeswapSellTools: state })).toEqual({ snap: true, import: false });
  });

  it('remembers the answers when signing out empties the store', () => {
    reducer(undefined, setSellTools({ snap: true, import: true }));
    expect(sellToolsOf({ capeswapSellTools: reducer(undefined, {}) })).toEqual({
      snap: true,
      import: true,
    });
  });
});
