import {handleOtaManifestRequest} from './otaManifest.js';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/health') {
      return new Response('ok', {
        status: 200,
        headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'},
      });
    }
    if (url.pathname === '/' || url.pathname === '/api/ota/manifest') {
      return handleOtaManifestRequest(request);
    }
    return new Response('Not found', {
      status: 404,
      headers: {'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store'},
    });
  },
};
