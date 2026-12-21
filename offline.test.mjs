import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

test('offline requests use cached assets and recover navigation without mixing in API responses', async () => {
  const origin = 'http://localhost';
  const handlers = {};
  const cache = {
    match: async key => {
      const path = typeof key === 'string' ? key : new URL(key.url).pathname;
      if (path === '/index.html') return new Response('shell');
      if (path === '/assets/app.js') return new Response('script');
    },
  };
  vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
    importScripts: () => {},
    self: { releaseId: 'demo', releaseAssets: ['/assets/app.js'], addEventListener: (name, handler) => { handlers[name] = handler; } },
    caches: { open: async () => cache }, location: { origin }, URL, Response,
    fetch: async () => { throw new Error('offline'); },
  });
  function request(path, mode = 'same-origin') {
    let response;
    handlers.fetch({ request: { method: 'GET', url: origin + path, mode },
      respondWith: promise => { response = promise; } });
    return response;
  }
  assert.equal(await (await request('/dashboard', 'navigate')).text(), 'shell');
  assert.equal(await (await request('/assets/app.js')).text(), 'script');
  assert.equal((await request('/missing.js')).status, 503);
  assert.equal(request('/api/test'), undefined);
});

test('installation waits for the entire offline release and rejects partial downloads', async () => {
  let install;
  let pending;
  const assets = ['/assets/app.js','/assets/app.css','/assets/font.woff2','/assets/pdf.worker.mjs'];
  const cache = { addAll: async paths => {
    for (const path of [...assets, '/index.html', '/manifest.json']) assert.ok(paths.includes(path));
    throw new Error('download interrupted');
  }};
  vm.runInNewContext(readFileSync('public/sw.js','utf8'), {
    importScripts: path => assert.equal(path, '/sw-assets.js'),
    self: {releaseId:'test', releaseAssets:assets, addEventListener: (name,handler) => {
      if (name === 'install') install = handler;
    }},
    caches: {open: async name => {assert.equal(name,'budgetlens-test'); return cache;}},
  });
  install({ waitUntil: promise => {pending = promise;} });
  await assert.rejects(pending, /download interrupted/);
});
