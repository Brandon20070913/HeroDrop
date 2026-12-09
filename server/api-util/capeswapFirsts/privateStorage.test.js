const {
  presign,
  cleanPrivatePhoto,
  putPrivatePhoto,
  privatePhotoLink,
  isStoredKey,
} = require('./privateStorage');
const core = require('../../../src/util/capeswapPhotoCore');
const { makeJpeg, makePng } = require('../../../src/util/capeswapPhotoTestPhotos');

const ENV = {
  PRIVATE_STORAGE_ENDPOINT: 'https://account.r2.cloudflarestorage.com',
  PRIVATE_STORAGE_BUCKET: 'capeswap-private',
  PRIVATE_STORAGE_KEY_ID: 'AKIDEXAMPLE',
  PRIVATE_STORAGE_SECRET: 'secret-example',
};

describe('CapeSwap Firsts private photo storage', () => {
  it('signs links exactly like the AWS example', () => {
    // From AWS's "Authenticating Requests: Using Query Parameters" example
    const url = presign({
      host: 'examplebucket.s3.amazonaws.com',
      path: '/test.txt',
      keyId: 'AKIAIOSFODNN7EXAMPLE',
      secret: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      date: new Date('2013-05-24T00:00:00Z'),
      expiresSeconds: 86400,
    });
    expect(url).toContain(
      'X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404'
    );
  });

  it('makes 5-minute links only for its own names, and only when set up', () => {
    const key = 'receipt/0123456789abcdef0123456789abcdef.jpg';
    expect(isStoredKey(key)).toBe(true);
    expect(isStoredKey('../receipt/x.jpg')).toBe(false);
    expect(privatePhotoLink(key, { env: {} })).toBe(null);
    const link = privatePhotoLink(key, { env: ENV });
    expect(link).toContain(`https://account.r2.cloudflarestorage.com/capeswap-private/${key}?`);
    expect(link).toContain('X-Amz-Expires=300');
    expect(privatePhotoLink('listing/abc.jpg', { env: ENV })).toBe(null);
  });

  it('takes the location out of a photo and refuses other kinds', () => {
    const withGps = makeJpeg();
    expect(core.detailsLeft(withGps).length).toBeGreaterThan(0);
    const cleaned = cleanPrivatePhoto(Buffer.from(withGps));
    expect(cleaned.ok).toBe(true);
    expect(cleaned.contentType).toBe('image/jpeg');
    expect(core.detailsLeft(cleaned.bytes)).toEqual([]);

    const png = cleanPrivatePhoto(Buffer.from(makePng()));
    expect(png.ok).toBe(true);
    expect(png.contentType).toBe('image/png');

    expect(cleanPrivatePhoto(Buffer.from('GIF89a....')).error).toBe('bad-type');
    expect(cleanPrivatePhoto(Buffer.alloc(11 * 1024 * 1024)).error).toBe('too-large');
  });

  it('stores under a random name with a signed request', async () => {
    const calls = [];
    const transport = (url, options) => {
      calls.push({ url, options });
      return Promise.resolve({ ok: true, status: 200 });
    };
    const key = await putPrivatePhoto({
      bytes: new Uint8Array([1, 2, 3]),
      contentType: 'image/jpeg',
      purpose: 'receipt',
      env: ENV,
      transport,
    });
    expect(isStoredKey(key)).toBe(true);
    expect(calls[0].url).toBe(`https://account.r2.cloudflarestorage.com/capeswap-private/${key}`);
    expect(calls[0].options.method).toBe('PUT');
    expect(calls[0].options.headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/
    );
    // The secret itself is never sent
    expect(JSON.stringify(calls[0].options.headers)).not.toContain('secret-example');
    await expect(
      putPrivatePhoto({
        bytes: new Uint8Array([1]),
        contentType: 'image/jpeg',
        purpose: 'receipt',
        env: {},
      })
    ).rejects.toThrow('setup-needed');
  });
});

describe('CapeSwap Firsts private photo storage and the content policy', () => {
  const { privateStorageOrigin } = require('./privateStorage');
  const STORAGE_KEYS = Object.keys(ENV);
  const saved = {};

  beforeEach(() => {
    STORAGE_KEYS.forEach(k => {
      saved[k] = process.env[k];
    });
  });
  afterEach(() => {
    STORAGE_KEYS.forEach(k => {
      if (saved[k] === undefined) {
        delete process.env[k];
      } else {
        process.env[k] = saved[k];
      }
    });
  });

  const imgSrcOf = () => {
    const { csp } = require('../../csp');
    const headers = {};
    const res = {
      locals: { cspNonce: 'n' },
      setHeader: (name, value) => {
        headers[name.toLowerCase()] = value;
      },
    };
    csp('/csp-report', false)({}, res, () => null);
    const policy = headers['content-security-policy'] || '';
    return (policy.split(';').find(part => part.trim().startsWith('img-src')) || '').trim();
  };

  it('knows where the links point', () => {
    expect(privateStorageOrigin(ENV)).toBe('https://account.r2.cloudflarestorage.com');
    expect(privateStorageOrigin({ ...ENV, PRIVATE_STORAGE_SECRET: '' })).toBeNull();
    expect(privateStorageOrigin({ ...ENV, PRIVATE_STORAGE_ENDPOINT: 'not a url' })).toBeNull();
  });

  it('lets pages show the private photo links, only while the storage is set up', () => {
    STORAGE_KEYS.forEach(k => {
      process.env[k] = ENV[k];
    });
    expect(imgSrcOf()).toContain('https://account.r2.cloudflarestorage.com');
    expect(imgSrcOf()).toContain('*.imgix.net');
    delete process.env.PRIVATE_STORAGE_ENDPOINT;
    expect(imgSrcOf()).not.toContain('r2.cloudflarestorage.com');
    expect(imgSrcOf()).toContain('*.imgix.net');
  });
});
