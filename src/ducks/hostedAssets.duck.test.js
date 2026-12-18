import { configureStore } from '@reduxjs/toolkit';
import * as log from '../util/log';
import hostedAssetsReducer, { fetchPageAssets } from './hostedAssets.duck';

// CapeSwap (A6 "Errors"): a mistyped Console page address (/p/<made up>) shows "page not
// found" without console errors; real failures are still logged.
const storeWith = assetByVersion =>
  configureStore({
    reducer: { hostedAssets: hostedAssetsReducer },
    preloadedState: {
      hostedAssets: { ...hostedAssetsReducer(undefined, { type: '@@INIT' }), version: 'v1' },
    },
    middleware: getDefault =>
      getDefault({ thunk: { extraArgument: { assetByVersion } }, serializableCheck: false }),
  });

const failWith = status => () => Promise.reject(Object.assign(new Error('failed'), { status }));

describe('fetchPageAssets errors', () => {
  let logSpy;
  beforeEach(() => {
    logSpy = jest.spyOn(log, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    logSpy.mockRestore();
  });

  it('does not log a missing page that has no fallback (a mistyped /p/ address)', async () => {
    const store = storeWith(failWith(404));
    await expect(
      store.dispatch(fetchPageAssets({ 'made-up': 'content/pages/made-up.json' }, false))
    ).rejects.toMatchObject({ status: 404 });
    expect(logSpy).not.toHaveBeenCalled();
  });

  it('logs other failures of a page without fallback', async () => {
    const store = storeWith(failWith(500));
    await expect(
      store.dispatch(fetchPageAssets({ about: 'content/pages/about.json' }, false))
    ).rejects.toMatchObject({ status: 500 });
    expect(logSpy).toHaveBeenCalledWith(
      expect.anything(),
      'page-asset-fetch-failed',
      expect.anything()
    );
  });

  it('logs a missing page that has a fallback (a page the site expects)', async () => {
    const store = storeWith(failWith(404));
    await expect(
      store.dispatch(fetchPageAssets({ landingPage: 'content/pages/landing-page.json' }, true))
    ).rejects.toMatchObject({ status: 404 });
    expect(logSpy).toHaveBeenCalledTimes(1);
  });
});
