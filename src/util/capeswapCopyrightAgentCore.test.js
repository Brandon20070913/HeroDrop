const {
  AGENT_LINES,
  agentLines,
  copyrightAgentFromEnv,
  isEmailAddress,
} = require('./capeswapCopyrightAgentCore');

const ALL = {
  CAPESWAP_COPYRIGHT_AGENT_NAME: 'Sample Agent Name',
  CAPESWAP_COPYRIGHT_AGENT_ADDRESS: '1 Sample Street, Sample City, ST 00000',
  CAPESWAP_COPYRIGHT_AGENT_PHONE: '+1 555 0100',
  CAPESWAP_COPYRIGHT_AGENT_EMAIL: 'agent@example.com',
};

describe('copyright agent settings', () => {
  it('reads the four settings, in the order the block shows them', () => {
    expect(AGENT_LINES.map(l => l.setting)).toEqual(Object.keys(ALL));
    expect(copyrightAgentFromEnv(ALL)).toEqual({
      name: 'Sample Agent Name',
      address: '1 Sample Street, Sample City, ST 00000',
      phone: '+1 555 0100',
      email: 'agent@example.com',
    });
  });

  it('gives empty text for a setting that is missing or only spaces', () => {
    expect(copyrightAgentFromEnv({})).toEqual({ name: '', address: '', phone: '', email: '' });
    expect(copyrightAgentFromEnv({ CAPESWAP_COPYRIGHT_AGENT_NAME: '   ' }).name).toBe('');
    expect(copyrightAgentFromEnv(undefined)).toEqual({
      name: '',
      address: '',
      phone: '',
      email: '',
    });
  });

  it('keeps the lines of an address written with \\n, and trims each', () => {
    const agent = copyrightAgentFromEnv({
      CAPESWAP_COPYRIGHT_AGENT_ADDRESS: ' 1 Sample Street \\n Sample City, ST 00000 ',
    });
    expect(agent.address).toBe('1 Sample Street\nSample City, ST 00000');
  });
});

describe('agentLines', () => {
  it('shows nothing when every setting is empty', () => {
    expect(agentLines(null)).toEqual([]);
    expect(agentLines(copyrightAgentFromEnv({}))).toEqual([]);
  });

  it('shows only the lines that have a value', () => {
    const agent = copyrightAgentFromEnv({
      CAPESWAP_COPYRIGHT_AGENT_NAME: 'Sample Agent Name',
      CAPESWAP_COPYRIGHT_AGENT_EMAIL: 'agent@example.com',
    });
    expect(agentLines(agent)).toEqual([
      { id: 'name', value: 'Sample Agent Name' },
      { id: 'email', value: 'agent@example.com' },
    ]);
  });

  it('shows all four when all are set', () => {
    expect(agentLines(copyrightAgentFromEnv(ALL)).map(l => l.id)).toEqual([
      'name',
      'address',
      'phone',
      'email',
    ]);
  });
});

describe('isEmailAddress', () => {
  it('tells an email address from other text', () => {
    expect(isEmailAddress('agent@example.com')).toBe(true);
    expect(isEmailAddress('agent at example dot com')).toBe(false);
    expect(isEmailAddress('agent@example')).toBe(false);
    expect(isEmailAddress('')).toBe(false);
  });
});
