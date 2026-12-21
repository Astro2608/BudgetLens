import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import config from './vite.config.ts';

test('offline inventory contains workers and fonts and changes across releases', () => {
  const plugin = config.plugins.find(item => item.name === 'budgetlens-offline-assets');
  function inventory(code) {
    let source;
    plugin.generateBundle.call({ emitFile(file) {
      assert.equal(file.fileName,'sw-assets.js');
      source = file.source;
    } }, {}, {
      'index.html': {type:'asset',source:'shell'},
      'assets/script.js': {type:'chunk',code},
      'assets/local.woff2': {type:'asset',source:'font'},
      'assets/pdf.worker.mjs': {type:'asset',source:'worker'},
    });
    const self = {};
    vm.runInNewContext(source, {self});
    return self;
  }
  const first = inventory('a');
  assert.deepEqual([...first.releaseAssets], ['/assets/local.woff2','/assets/pdf.worker.mjs','/assets/script.js']);
  assert.notEqual(first.releaseId, inventory('b').releaseId);
});

function luminance(hex) {
  const channels = hex.match(/[a-f0-9]{2}/gi).map(pair => parseInt(pair,16) / 255)
    .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
}

test('body, secondary, accent and action colors meet 4.5:1 on main surfaces', () => {
  const css = readFileSync('src/styles/horizon.css','utf8');
  const themes = [...css.matchAll(/(?:^:root|^\[data-theme=dark\])\s*\{([^}]+)\}/gm)].slice(0,2);
  assert.equal(themes.length,2);
  for (const [,block] of themes) {
    const colors = Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w{6});/g)].map(([,key,value]) => [key,value]));
    function check(a,b) {
      const [low,high] = [a,b].map(luminance).sort((x,y) => x-y);
      assert.ok((high+.05)/(low+.05) >= 4.5, a + ' on ' + b);
    }
    for (const ink of ['text-main','text-muted','text-subtle','accent','apricot']) {
      for (const surface of ['bg-card','bg-input','bg-canvas-subtle']) check(colors[ink], colors[surface]);
    }
    check('#ffffff',colors.action);
  }
  for (const [,end] of css.matchAll(/--action-fill:linear-gradient\(110deg,var\(--action\),(#\w{6})\)/g)) {
    assert.ok(1.05 / (luminance(end)+.05) >= 4.5);
  }
});

import { validAmount, splitAmount } from './src/utils/entryAmount.ts';

test('entry precision follows the account currency', () => {
  assert.ok(validAmount(0.29,'SGD'));
  for (const value of [0, -1, Infinity, NaN, 0.001, 12.345]) assert.ok(!validAmount(value,'SGD'));
  assert.ok(!validAmount(1.5,'JPY'));
  assert.ok(validAmount(1,'JPY'));
});

test('split payments preserve the last cent or yen', () => {
  const shares = ['a','b','c'].map(id => ({id,weight:1}));
  assert.deepEqual(splitAmount(10,'SGD',shares),{a:3.33,b:3.34,c:3.33});
  assert.deepEqual(splitAmount(10,'JPY',shares),{a:3,b:4,c:3});
});
