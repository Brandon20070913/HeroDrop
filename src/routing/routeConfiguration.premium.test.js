// The two Premium addresses exist only while Premium is switched on.
// Each test loads the list of addresses with its own Premium settings, so nothing here depends
// on how the real switch stands.
const loadRoutes = premiumSettings => {
  let routes;
  jest.isolateModules(() => {
    jest.doMock('../config/configHeroDropPremium', () => ({
      __esModule: true,
      default: premiumSettings,
    }));
    const routeConfiguration = require('./routeConfiguration').default;
    routes = routeConfiguration({}, { private: false });
  });
  return routes;
};

const byName = (routes, name) => routes.find(route => route.name === name);

describe('the Premium addresses', () => {
  it('are there while Premium is on, at the addresses in the settings', () => {
    const routes = loadRoutes({
      premiumOn: true,
      pagePath: '/premium',
      welcomePath: '/premium/welcome',
    });

    expect(byName(routes, 'PremiumPage').path).toBe('/premium');
    expect(byName(routes, 'PremiumWelcomePage').path).toBe('/premium/welcome');
    // Anyone may open them: neither asks for a sign-in
    expect(byName(routes, 'PremiumPage').auth).toBeFalsy();
    expect(byName(routes, 'PremiumWelcomePage').auth).toBeFalsy();
  });

  it('are not there at all while Premium is off, so they give the usual "not found" page', () => {
    const routes = loadRoutes({
      premiumOn: false,
      pagePath: '/premium',
      welcomePath: '/premium/welcome',
    });

    expect(byName(routes, 'PremiumPage')).toBeUndefined();
    expect(byName(routes, 'PremiumWelcomePage')).toBeUndefined();
    expect(routes.some(route => /premium/i.test(route.path))).toBe(false);
    // The rest of the site is untouched
    expect(byName(routes, 'LandingPage').path).toBe('/');
  });
});
