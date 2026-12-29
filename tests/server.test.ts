import assert from 'node:assert/strict';
import test from 'node:test';

import { cleanServer } from '../src/api/server.ts';

test('адрес сервера: домашний — http, домен — https, лишнее отрезается', () => {
  assert.equal(cleanServer(' 192.168.0.104:8000 '), 'http://192.168.0.104:8000');
  assert.equal(cleanServer('star.example.com'), 'https://star.example.com');
  assert.equal(cleanServer('https://star.example.com/mobile-module/?x=1'), 'https://star.example.com');
  for (const bad of ['', '   ', 'мой сервер', 'ftp://x.y']) assert.equal(cleanServer(bad), null, bad);
});
