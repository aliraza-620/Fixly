import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

delete process.env.DB_PATH;
delete process.env.JWT_SECRET;
process.env.VERCEL = '1';
process.env.NODE_ENV = 'production';

const { DB_PATH } = await import('../server/config.js');
const { default: db } = await import('../server/db.js');
const { default: app } = await import('../api/index.js');

let server, base;

before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  db.close();
  for (const suffix of ['', '-wal', '-shm']) {
    fs.rmSync(DB_PATH + suffix, { force: true });
  }
  fs.rmSync(path.join(path.dirname(DB_PATH), '.jwt_secret'), { force: true });
});

test('vercel mode boots with /tmp DB, handles X-Forwarded-For, register, and login', async () => {
  assert.equal(path.dirname(DB_PATH), os.tmpdir());

  const headers = {
    'Content-Type': 'application/json',
    'X-Forwarded-For': '203.0.113.10',
  };

  const providersRes = await fetch(base + '/api/providers', { headers: { 'X-Forwarded-For': '203.0.113.10' } });
  assert.equal(providersRes.status, 200);
  const providersData = await providersRes.json();
  assert.equal(providersData.providers.length, 6);

  const regRes = await fetch(base + '/api/auth/register', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      name: 'Vercel User',
      email: 'vercel.test.user@example.com',
      phone: '03001234567',
      password: 'Password@123',
    }),
  });
  assert.equal(regRes.status, 201);
  const regData = await regRes.json();
  assert.equal(regData.user.email, 'vercel.test.user@example.com');
  assert.match(regRes.headers.get('set-cookie') || '', /fixly_token=.*Secure/i);

  const loginRes = await fetch(base + '/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      email: 'customer@fixly.pk',
      password: 'Customer@123',
    }),
  });
  assert.equal(loginRes.status, 200);
  const loginData = await loginRes.json();
  assert.equal(loginData.user.email, 'customer@fixly.pk');
});
