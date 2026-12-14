const { envNameOf, isLaunchBasicOn, launchBasicSwitches } = require('./switches');

describe('launch basics switches', () => {
  it('names the server setting after the build id', () => {
    expect(envNameOf('usOnly')).toBe('LAUNCH_US_ONLY_ENABLED');
    expect(envNameOf('certCheck')).toBe('LAUNCH_CERT_CHECK_ENABLED');
  });

  it('starts with every build off', () => {
    expect(isLaunchBasicOn('usOnly', {})).toBe(false);
    expect(isLaunchBasicOn('certCheck', {})).toBe(false);
    // Every build in the file starts off
    const all = launchBasicSwitches({});
    expect(Object.keys(all)).toEqual(expect.arrayContaining(['usOnly', 'certCheck', 'idChecked']));
    expect(Object.values(all).every(on => on === false)).toBe(true);
  });

  it('lets the server setting turn a build on and off', () => {
    expect(isLaunchBasicOn('usOnly', { LAUNCH_US_ONLY_ENABLED: 'true' })).toBe(true);
    expect(isLaunchBasicOn('usOnly', { LAUNCH_US_ONLY_ENABLED: ' TRUE ' })).toBe(true);
    expect(isLaunchBasicOn('usOnly', { LAUNCH_US_ONLY_ENABLED: 'false' })).toBe(false);
    // Anything else follows the file
    expect(isLaunchBasicOn('usOnly', { LAUNCH_US_ONLY_ENABLED: 'yes' })).toBe(false);
    const one = launchBasicSwitches({ LAUNCH_US_ONLY_ENABLED: 'true' });
    expect(one.usOnly).toBe(true);
    expect(Object.keys(one).filter(id => one[id])).toEqual(['usOnly']);
  });

  it('says off for a build that does not exist', () => {
    expect(isLaunchBasicOn('nothing', { LAUNCH_NOTHING_ENABLED: 'true' })).toBe(false);
  });
});
