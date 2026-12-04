const GITHUB_RELEASES_DOWNLOAD_PREFIX = 'https://github.com/vega-org/vega-ota/releases/download/';
const RUNTIME_VERSION_PATTERN = /^[0-9A-Za-z._-]{1,64}$/;
const ALLOWED_PLATFORMS = new Set(['android', 'ios']);
const ALLOWED_CHANNELS = new Set(['stable', 'beta', 'internal']);

function textResponse(body, status, extraHeaders = {}) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex',
      ...extraHeaders,
    },
  });
}

function noUpdateResponse(cacheControl = 'private, max-age=0') {
  return new Response(null, {
    status: 204,
    headers: {
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'Cache-Control': cacheControl,
      'X-Robots-Tag': 'noindex',
    },
  });
}

function splitSfvDictionaryMembers(headerValue) {
  const members = [];
  let current = '';
  let inQuotes = false;
  let escape = false;

  for (let i = 0; i < headerValue.length; i++) {
    const ch = headerValue[i];
    if (inQuotes) {
      current += ch;
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inQuotes = false;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
      current += ch;
    } else if (ch === ',') {
      members.push(current);
      current = '';
    } else {
      current += ch;
    }
  }

  if (current) {
    members.push(current);
  }
  return members;
}

export function parseExtraParamsChannel(headerValue) {
  if (typeof headerValue !== 'string' || !headerValue.trim()) {
    return null;
  }

  for (const rawMember of splitSfvDictionaryMembers(headerValue)) {
    const member = rawMember.trim();
    if (!member) continue;

    const eqIndex = member.indexOf('=');
    if (eqIndex === -1) continue;

    const key = member.slice(0, eqIndex).trim();
    if (key !== 'channel') continue;

    const rawValue = member.slice(eqIndex + 1).trim();
    if (!rawValue.startsWith('"')) {
      return rawValue.split(';')[0].trim().toLowerCase();
    }

    let decoded = '';
    let escape = false;
    for (let i = 1; i < rawValue.length; i++) {
      const ch = rawValue[i];
      if (escape) {
        decoded += ch;
        escape = false;
        continue;
      }
      if (ch === '\\') {
        escape = true;
        continue;
      }
      if (ch === '"') {
        return decoded.trim().toLowerCase();
      }
      decoded += ch;
    }
    return null;
  }

  return null;
}

function isAllowedAssetUrl(value) {
  return typeof value === 'string' && value.startsWith(GITHUB_RELEASES_DOWNLOAD_PREFIX);
}

function validateManifestAssets(manifest, expectedRuntimeVersion) {
  if (!manifest || typeof manifest !== 'object') return false;
  if (typeof manifest.id !== 'string' || !manifest.id) return false;
  if (manifest.runtimeVersion !== expectedRuntimeVersion) return false;
  if (!isAllowedAssetUrl(manifest.launchAsset?.url)) return false;
  if (manifest.assets !== undefined) {
    if (!Array.isArray(manifest.assets)) return false;
    for (const asset of manifest.assets) {
      if (!isAllowedAssetUrl(asset?.url)) return false;
    }
  }
  return true;
}

export async function handleOtaManifestRequest(request, fetchFn = fetch) {
  if (request.method !== 'GET') {
    return textResponse('Method not allowed', 405, {Allow: 'GET'});
  }

  const url = new URL(request.url);
  const platform = (request.headers.get('expo-platform') || url.searchParams.get('platform') || '').trim().toLowerCase();
  if (!ALLOWED_PLATFORMS.has(platform)) {
    return textResponse('Invalid or missing expo-platform', 400);
  }

  const runtimeVersion = (request.headers.get('expo-runtime-version') || url.searchParams.get('runtimeVersion') || '').trim();
  if (!RUNTIME_VERSION_PATTERN.test(runtimeVersion)) {
    return textResponse('Invalid or missing expo-runtime-version', 400);
  }

  const extraChannel = parseExtraParamsChannel(request.headers.get('expo-extra-params'));
  const channel = (
    extraChannel ??
    url.searchParams.get('channel') ??
    request.headers.get('expo-channel-name') ??
    'stable'
  )
    .trim()
    .toLowerCase();
  if (!ALLOWED_CHANNELS.has(channel)) {
    return textResponse('Invalid expo-channel-name', 400);
  }

  const releaseTag = `ota-latest-${channel}-${runtimeVersion}`;
  const pointerUrl = `${GITHUB_RELEASES_DOWNLOAD_PREFIX}${encodeURIComponent(releaseTag)}/pointer-${platform}.json`;

  let pointerRes;
  try {
    pointerRes = await fetchFn(pointerUrl, {
      headers: {'User-Agent': 'vega-ota-worker'},
      cf: {cacheTtl: 60, cacheEverything: true},
    });
  } catch {
    return textResponse('Upstream GitHub Releases fetch failed', 502);
  }

  if (pointerRes.status === 404) {
    return noUpdateResponse('public, max-age=60');
  }

  if (!pointerRes.ok) {
    return textResponse('Upstream GitHub Releases error', 502);
  }

  let pointer;
  try {
    pointer = await pointerRes.json();
  } catch {
    return textResponse('Invalid upstream pointer JSON', 502);
  }

  if (
    !pointer ||
    pointer.schema !== 1 ||
    typeof pointer.manifest !== 'string' ||
    !pointer.manifest.length ||
    typeof pointer.signature !== 'string'
  ) {
    return textResponse('Invalid upstream pointer payload', 502);
  }

  const signatureHeader = pointer.signature.trim();
  if (!/^sig="[^"]+"/.test(signatureHeader) || /[\r\n]/.test(signatureHeader)) {
    return textResponse('Invalid upstream signature header', 502);
  }

  let parsedManifest;
  try {
    parsedManifest = JSON.parse(pointer.manifest);
  } catch {
    return textResponse('Invalid upstream manifest JSON', 502);
  }

  if (!validateManifestAssets(parsedManifest, runtimeVersion)) {
    return textResponse('Manifest failed origin/runtime validation', 502);
  }

  const currentUpdateId = request.headers.get('expo-current-update-id')?.trim();
  if (
    currentUpdateId &&
    currentUpdateId.toLowerCase() === parsedManifest.id.toLowerCase()
  ) {
    return noUpdateResponse('private, max-age=0');
  }

  return new Response(pointer.manifest, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'expo-protocol-version': '1',
      'expo-sfv-version': '0',
      'expo-signature': signatureHeader,
      'Cache-Control': 'private, max-age=0',
      'X-Robots-Tag': 'noindex',
    },
  });
}
