/**
 * New 12 (1): the server draws the page in the language of the visitor's cookie, but only a
 * language on offer (the switches decide).
 */
// The site address is read when the module loads
const savedRoot = process.env.REACT_APP_MARKETPLACE_ROOT_URL;
process.env.REACT_APP_MARKETPLACE_ROOT_URL = 'http://localhost:3000';
const dataLoader = require('./dataLoader');
if (savedRoot === undefined) {
  delete process.env.REACT_APP_MARKETPLACE_ROOT_URL;
} else {
  process.env.REACT_APP_MARKETPLACE_ROOT_URL = savedRoot;
}

// A store that only records what the data loader puts in it
const appInfoWith = dispatched => ({
  matchPathname: () => [],
  configureStore: () => ({
    dispatch: action => {
      dispatched.push(action);
      return Promise.resolve();
    },
    getState: () => ({}),
  }),
  routeConfiguration: () => [],
  appCdnAssets: {},
  loadAppConfig: () => Promise.resolve({ defaultConfig: {}, mergeConfig: () => ({}) }),
  fetchAppAssets: () => () => Promise.resolve({}),
});

const languageAction = dispatched =>
  dispatched.find(a => a.type === 'app/capeswapNew12/SET_LANGUAGE');

const run = (env, cookie) => {
  const saved = { ...process.env };
  Object.assign(process.env, env);
  const dispatched = [];
  try {
    dataLoader.loadData('/', {}, appInfoWith(dispatched), { languageCookie: cookie });
  } catch (e) {
    // Only the language step matters here
  } finally {
    process.env = saved;
  }
  return languageAction(dispatched);
};

describe('dataLoader: the page language', () => {
  it('is English while the switch is off, whatever the cookie says', () => {
    expect(run({ NEW12_LANGUAGES_ENABLED: 'false' }, 'de').payload).toBeNull();
  });

  it('is the cookie language when it is on offer', () => {
    expect(run({ NEW12_LANGUAGES_ENABLED: 'true' }, 'de').payload).toBe('de');
  });

  it('ignores a cookie that names no language on offer', () => {
    expect(run({ NEW12_LANGUAGES_ENABLED: 'true' }, 'xx').payload).toBeNull();
    expect(
      run({ NEW12_LANGUAGES_ENABLED: 'true', NEW12_RIGHT_TO_LEFT_ENABLED: 'false' }, 'ar').payload
    ).toBeNull();
    expect(
      run({ NEW12_LANGUAGES_ENABLED: 'true', NEW12_RIGHT_TO_LEFT_ENABLED: 'true' }, 'ar').payload
    ).toBe('ar');
  });
});
