import test from 'node:test';
import assert from 'node:assert/strict';
import {handleOtaManifestRequest} from '../src/otaManifest.js';
import worker from '../src/index.js';

const validManifest = {
  id: '11111111-2222-4333-8444-555555555555',
  createdAt: '2026-12-03T10:00:00.000Z',
  runtimeVersion: '5.5.2-native.1',
  launchAsset: {
    key: 'bundle-key',
    contentType: 'application/javascript',
    url: 'https://github.com/vega-org/vega-ota/releases/download/ota-stable-5.5.2-native.1-abc1234-1/bundle-android.hbc',
    hash: 'abc123',
  },
  assets: [
    {
      key: 'asset-key',
      contentType: 'image/png',
      fileExtension: '.png',
      url: 'https://github.com/vega-org/vega-ota/releases/download/ota-stable-5.5.2-native.1-abc1234-1/asset-1.png',
      hash: 'def456',
    },
  ],
};

function makePointer(manifestBody, signature = 'sig="dGVzdA==", keyid="vega-ota-main", alg="rsa-v1_5-sha256"', schema = 1) {
  return JSON.stringify({
    schema,
    manifest: manifestBody,
    signature,
    manifestSha256: '00'.repeat(32),
  });
}

test('returns 200 with exact signed manifest bytes and expo headers', async () => {
  const manifestBody = `{ "id" : "${validManifest.id}", "createdAt": "${validManifest.createdAt}", "runtimeVersion": "${validManifest.runtimeVersion}", "launchAsset": ${JSON.stringify(validManifest.launchAsset)}, "assets": ${JSON.stringify(validManifest.assets)} }`;
  const sigHeader = 'sig="dGVzdA==", keyid="vega-ota-main", alg="rsa-v1_5-sha256"';
  const requestedUrls = [];

  const mockFetch = async url => {
    requestedUrls.push(url);
    if (url.endsWith('/pointer-android.json')) {
      return new Response(makePointer(manifestBody, `${sigHeader}\n`), {status: 200});
    }
    return new Response('Not found', {status: 404});
  };

  const req = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'android',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-channel-name': 'stable',
    },
  });

  const res = await handleOtaManifestRequest(req, mockFetch);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), manifestBody);
  assert.equal(res.headers.get('expo-protocol-version'), '1');
  assert.equal(res.headers.get('expo-sfv-version'), '0');
  assert.equal(res.headers.get('expo-signature'), sigHeader);
  assert.deepEqual(requestedUrls, [
    'https://github.com/vega-org/vega-ota/releases/download/ota-latest-stable-5.5.2-native.1/pointer-android.json',
  ]);
});

test('Expo-Extra-Params overrides embedded expo-channel-name for beta channel', async () => {
  const manifestBody = JSON.stringify(validManifest);
  const requestedUrls = [];

  const mockFetch = async url => {
    requestedUrls.push(url);
    return new Response(makePointer(manifestBody), {status: 200});
  };

  const req = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'android',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-channel-name': 'stable',
      'expo-extra-params': 'channel="beta"',
    },
  });

  const res = await handleOtaManifestRequest(req, mockFetch);
  assert.equal(res.status, 200);
  assert.equal(
    requestedUrls[0],
    'https://github.com/vega-org/vega-ota/releases/download/ota-latest-beta-5.5.2-native.1/pointer-android.json',
  );
});

test('parses multi-key Expo-Extra-Params and ignores other_channel', async () => {
  const manifestBody = JSON.stringify(validManifest);
  const requestedUrls = [];

  const mockFetch = async url => {
    requestedUrls.push(url);
    return new Response(makePointer(manifestBody), {status: 200});
  };

  const multiKeyReq = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'ios',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-channel-name': 'stable',
      'expo-extra-params': 'foo="bar, channel=\\"evil\\"", other_channel="beta", channel="beta";q=1',
    },
  });
  const res1 = await handleOtaManifestRequest(multiKeyReq, mockFetch);
  assert.equal(res1.status, 200);
  assert.equal(
    requestedUrls[0],
    'https://github.com/vega-org/vega-ota/releases/download/ota-latest-beta-5.5.2-native.1/pointer-ios.json',
  );

  const unrelatedKeyReq = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'ios',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-channel-name': 'stable',
      'expo-extra-params': 'other_channel="beta"',
    },
  });
  const res2 = await handleOtaManifestRequest(unrelatedKeyReq, mockFetch);
  assert.equal(res2.status, 200);
  assert.equal(
    requestedUrls[1],
    'https://github.com/vega-org/vega-ota/releases/download/ota-latest-stable-5.5.2-native.1/pointer-ios.json',
  );
});

test('returns 400 when Expo-Extra-Params specifies an invalid channel', async () => {
  const req = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'android',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-channel-name': 'stable',
      'expo-extra-params': 'channel="nightly"',
    },
  });

  const res = await handleOtaManifestRequest(req, async () => new Response('unexpected', {status: 500}));
  assert.equal(res.status, 400);
});

test('returns 204 when client already runs the latest update id', async () => {
  const manifestBody = JSON.stringify(validManifest);
  const mockFetch = async () => new Response(makePointer(manifestBody), {status: 200});

  const req = new Request('https://ota.vega-app.in/api/ota/manifest', {
    headers: {
      'expo-platform': 'android',
      'expo-runtime-version': '5.5.2-native.1',
      'expo-current-update-id': '11111111-2222-4333-8444-555555555555',
    },
  });

  const res = await handleOtaManifestRequest(req, mockFetch);
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('expo-protocol-version'), '1');
});

test('returns 204 when no OTA pointer exists yet for runtimeVersion', async () => {
  const mockFetch = async () => new Response('Not found', {status: 404});
  const req = new Request('https://ota.vega-app.in/', {
    headers: {
      'expo-platform': 'ios',
      'expo-runtime-version': '5.5.2-native.1',
    },
  });

  const res = await handleOtaManifestRequest(req, mockFetch);
  assert.equal(res.status, 204);
});

test('rejects invalid pointer schema, signature injection, mismatched runtime, and non-GitHub URLs', async () => {
  const makeReq = () =>
    new Request('https://ota.vega-app.in/api/ota/manifest', {
      headers: {
        'expo-platform': 'android',
        'expo-runtime-version': '5.5.2-native.1',
      },
    });

  const badSchemaRes = await handleOtaManifestRequest(
    makeReq(),
    async () => new Response(makePointer(JSON.stringify(validManifest), undefined, 2), {status: 200}),
  );
  assert.equal(badSchemaRes.status, 502);

  const badSigRes = await handleOtaManifestRequest(
    makeReq(),
    async () => new Response(makePointer(JSON.stringify(validManifest), 'sig="abc"\r\nX-Injected: 1'), {status: 200}),
  );
  assert.equal(badSigRes.status, 502);

  const badRuntimeRes = await handleOtaManifestRequest(
    makeReq(),
    async () =>
      new Response(
        makePointer(JSON.stringify({...validManifest, runtimeVersion: '5.5.3-native.1'})),
        {status: 200},
      ),
  );
  assert.equal(badRuntimeRes.status, 502);

  const tamperedManifest = {
    ...validManifest,
    launchAsset: {
      ...validManifest.launchAsset,
      url: 'https://evil.example.com/bundle.hbc',
    },
  };
  const badUrlRes = await handleOtaManifestRequest(
    makeReq(),
    async () => new Response(makePointer(JSON.stringify(tamperedManifest)), {status: 200}),
  );
  assert.equal(badUrlRes.status, 502);

  const legacyRepoManifest = {
    ...validManifest,
    launchAsset: {
      ...validManifest.launchAsset,
      url: 'https://github.com/vega-org/vega-app/releases/download/ota-stable-5.5.2-native.1-abc1234-1/bundle-android.hbc',
    },
  };
  const legacyRepoRes = await handleOtaManifestRequest(
    makeReq(),
    async () => new Response(makePointer(JSON.stringify(legacyRepoManifest)), {status: 200}),
  );
  assert.equal(legacyRepoRes.status, 502);
});

test('worker entrypoint handles /health and 404s unknown routes', async () => {
  const health = await worker.fetch(new Request('https://ota.vega-app.in/health'));
  assert.equal(health.status, 200);
  assert.equal(await health.text(), 'ok');

  const notFound = await worker.fetch(new Request('https://ota.vega-app.in/unknown'));
  assert.equal(notFound.status, 404);
});
