/**
 * The rights-owner help page: the server sends the copyright agent's details from its settings
 * with every page, and an empty setting stays empty.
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

const EMPTY = {
  CAPESWAP_COPYRIGHT_AGENT_NAME: '',
  CAPESWAP_COPYRIGHT_AGENT_ADDRESS: '',
  CAPESWAP_COPYRIGHT_AGENT_PHONE: '',
  CAPESWAP_COPYRIGHT_AGENT_EMAIL: '',
};

const agentSent = env => {
  const saved = { ...process.env };
  Object.assign(process.env, EMPTY, env);
  const dispatched = [];
  try {
    dataLoader.loadData('/', {}, appInfoWith(dispatched), {});
  } catch (e) {
    // Only the agent step matters here
  } finally {
    process.env = saved;
  }
  return dispatched.find(a => a.type === 'app/capeswapCopyrightAgent/SET_AGENT')?.payload;
};

describe('dataLoader: the copyright agent', () => {
  it('sends empty lines while nothing is set', () => {
    expect(agentSent({})).toEqual({ name: '', address: '', phone: '', email: '' });
  });

  it('sends what is set', () => {
    expect(
      agentSent({
        CAPESWAP_COPYRIGHT_AGENT_NAME: 'Sample Agent Name',
        CAPESWAP_COPYRIGHT_AGENT_EMAIL: 'agent@example.com',
      })
    ).toEqual({ name: 'Sample Agent Name', address: '', phone: '', email: 'agent@example.com' });
  });
});
