import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [base, devtools, credentialsFile, csvFile] = process.argv.slice(2);
assert.match(base || '', /^http:\/\/127\.0\.0\.1(?::\d+)?$/);
assert.match(devtools || '', /^http:\/\/127\.0\.0\.1:\d+$/);
const fixture = JSON.parse(readFileSync(credentialsFile, 'utf8').replace(/^\uFEFF/, ''));
assert.match(fixture.identity, /@example\.invalid$/);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(test, label) {
  let last;
  for (let attempt = 0; attempt < 105; attempt++) {
    try { if (await test()) return; } catch (error) { last = error; }
    await wait(200);
  }
  throw new Error(label + (last ? ': ' + last.message : ''));
}
const missing = await fetch(base + '/api/unknown');
assert.equal(missing.status, 404);
assert.ok(!(await missing.text()).includes('<div id="root">'));
for (const url of ['/_/', '/api/collections/_superusers/records', '/api/custom/auth/login', '/api/ops/metrics', '/api/ops/backup-token']) {
  assert.equal((await fetch(base + url)).status, 404, url);
}
assert.equal((await fetch(base + '/api/health')).status, 200);
const readiness = await fetch(base + '/api/ready');
assert.equal(readiness.status, 200);
assert.match(readiness.headers.get('x-request-id') || '', /^[a-f0-9]{32}$/);

let target;
await until(async () => {
  const targets = await (await fetch(devtools + '/json/list')).json();
  target = targets.find((entry) => entry.type === 'page');
  return Boolean(target);
}, 'Open headless Chrome');
const cdp = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve, reject) => {
  cdp.addEventListener('open', resolve, { once: true });
  cdp.addEventListener('error', reject, { once: true });
});
const pending = new Map();
let requestId = 0;
cdp.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  if (!pending.has(message.id)) return;
  const callbacks = pending.get(message.id);
  pending.delete(message.id);
  if (message.error) callbacks.reject(new Error(message.error.message));
  else callbacks.resolve(message.result);
});
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    pending.set(id, { resolve, reject });
    cdp.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const { result, exceptionDetails } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

async function signIn(role, account) {
  assert.match(account.identity, /@example\.invalid$/);
  await until(() => evaluate("location.pathname === '/login' && Boolean(document.querySelector('#email'))"), 'Show sign-in form');
  await evaluate(`Array.from(document.querySelectorAll('[aria-pressed]')).find(e => e.textContent.includes(${JSON.stringify(role)})).click()`);
  await evaluate(`(() => {
    const set = (name, value) => {
      const input = document.querySelector(name);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', {bubbles: true}));
    };
    set('#email', ${JSON.stringify(account.identity)});
    set('#password', ${JSON.stringify(account.password)});
  })()`);
  await evaluate("document.querySelector('form button[type=submit]').click()");
}

async function checkPages(role, routes) {
  for (const route of routes) {
    const path = '/' + role + route;
    await until(() => evaluate(`Boolean(document.querySelector('aside a[href="${path}"]'))`), 'Open ' + role + ' navigation');
    await evaluate(`document.querySelector('aside a[href="${path}"]').click()`);
    await until(() => evaluate(`location.pathname === '${path}' &&
      Boolean(document.querySelector('main')?.innerText.trim()) &&
      !document.querySelector('main > p[role=status]') &&
      !document.querySelector('main [aria-label="Loading content"]')`), 'Render ' + path);
    await wait(200);
    assert.equal(await evaluate("document.querySelector('main [role=alert]')?.innerText || ''"), '', path);
    assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true, path);
    if (path === '/admin/reports') {
      const folder = dirname(credentialsFile);
      await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
      for (const [label, extension, signature] of [['Excel', '.xlsx', 'PK'], ['PDF', '.pdf', '%PDF-']]) {
        const selector = 'button[aria-label="Export session reports as ' + label + '"]:not(:disabled)';
        await until(() => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`), 'Enable ' + label);
        await evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);
        await until(() => {
          const name = readdirSync(folder).find(file => file.startsWith('admin-session-reports-') && file.endsWith(extension));
          return name && readFileSync(join(folder, name)).toString('ascii', 0, signature.length) === signature;
        }, 'Download ' + label + ' session report');
      }
      console.log('PASS Excel and PDF downloads from session reports');
    }
    if (path === '/professor/schedule' || path === '/student/courses' || path === '/ta/subjects') {
      await until(() => evaluate("document.querySelector('main')?.innerText.includes('Gateway fixture')"), 'Published class on ' + path);
    }
  }
  await evaluate("document.querySelector('aside .campus-account button').click()");
  await until(() => evaluate("location.pathname === '/login'"), 'Sign out ' + role);
}

try {
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*://fonts.googleapis.com/*', '*://fonts.gstatic.com/*'] });
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: base + '/admin/schedule' });
  await until(() => evaluate("location.pathname === '/login' && Boolean(document.querySelector('#email'))"), 'Redirect protected deep link to login');
  await evaluate("document.querySelector('#email').focus()");
  await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
  assert.equal(await evaluate("document.activeElement.id"), 'password');
  assert.equal(await evaluate("document.querySelectorAll('[aria-pressed]').length"), 4);
  assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
  assert.equal(await evaluate("document.querySelector('#remember-session').checked"), false);
  await signIn('Admin', fixture);
  await until(() => evaluate("location.pathname === '/admin/schedule' && Boolean(document.querySelector('input[type=file]'))"), 'Sign in to intended admin URL');
  const jar = await send('Network.getCookies', { urls: [base] });
  const session = jar.cookies.find((entry) => entry.name === '__Host-attendance');
  assert.ok(session?.httpOnly && session.secure && session.session);
  assert.equal(await evaluate("document.cookie.includes('attendance')"), false);
  assert.equal(await evaluate("Object.keys(localStorage).some(key => /auth_token|pocketbase_auth|attendance_auth/.test(key))"), false);
  await send('Page.reload');
  await until(() => evaluate("location.pathname === '/admin/schedule' && Boolean(document.querySelector('input[type=file]'))"), 'Restore session after reload');

  if (csvFile) {
    await until(() => evaluate("Boolean(document.querySelector('input[type=file]:not(:disabled)'))"), 'Wait for timetable lookups');
    const { root } = await send('DOM.getDocument');
    const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
    await send('DOM.setFileInputFiles', { files: [csvFile], nodeId });
    await until(() => evaluate("document.body.innerText.includes('Imported 1 schedule entries')"), 'Import the timetable CSV');
    await evaluate("Array.from(document.querySelectorAll('button')).find(e => e.textContent.trim() === 'Edit').click()");
    await until(() => evaluate("Boolean(document.querySelector('dialog[open] [aria-label=\"Set start time\"]'))"), 'Open timetable dialog');
    await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await until(() => evaluate("!document.querySelector('dialog[open]')"), 'Dismiss timetable dialog with Escape');
    await evaluate("Array.from(document.querySelectorAll('button')).find(e => /save draft/i.test(e.textContent)).click()");
    await until(() => evaluate("Array.from(document.querySelectorAll('button')).some(e => /^Publish$/i.test(e.textContent.trim()) && !e.disabled)"),
      'Enable publication only after draft save');
    await evaluate("Array.from(document.querySelectorAll('button')).find(e => /^Publish$/i.test(e.textContent.trim())).click()");
    await until(() => evaluate("document.body.innerText.includes('published successfully')"), 'Publish the imported timetable');
  }

  if (fixture.roles && csvFile) {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await checkPages('admin', ['', '/rooms', '/users', '/reports', '/settings']);
    await signIn('Professor', fixture.roles.professor);
    await checkPages('professor', ['', '/courses', '/attendance', '/analytics', '/schedule', '/settings']);
    await signIn('Student', fixture.roles.student);
    await checkPages('student', ['', '/courses', '/history', '/warnings', '/profile']);
    await signIn('Teaching assistant', fixture.roles.ta);
    await checkPages('ta', ['', '/subjects', '/attendance', '/reports', '/profile']);
    console.log('PASS all four role dashboards, navigation, published Saturday class and sign-out');
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  }
  await send('Page.navigate', { url: base + '/forgot-password' });
  await until(() => evaluate("Boolean(document.querySelector('input[type=email]'))"), 'Open password recovery directly');
  await evaluate("document.querySelector('button[lang=ar]').click()");
  await until(() => evaluate("document.documentElement.dir === 'rtl'"), 'Switch the recovery page to Arabic RTL');
  assert.equal(await evaluate("document.documentElement.scrollWidth <= window.innerWidth"), true);
  console.log('PASS mobile keyboard flow, four role choices, secure session restore, deep links, API isolation and Arabic RTL');
  if (csvFile) console.log('PASS timetable CSV import, draft save and publish through the browser');
 } catch (error) {
  console.error(await evaluate('JSON.stringify({path: location.pathname, title: document.title, alerts: [...document.querySelectorAll("[role=alert], [role=status]")].map(e => e.innerText).filter(Boolean), page: document.body?.innerText?.slice(0,300)})'));
  throw error;
} finally {
  cdp.close();
}
