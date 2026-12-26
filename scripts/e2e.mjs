/**
 * End-to-end checks against a production build.
 *
 *   npm run build
 *   npm run test:e2e
 *
 * The script starts `next start` on a free port unless E2E_BASE points at a
 * server that is already running, then drives the installed Edge through the
 * flows that unit tests cannot reach: the boot curtain, the two-screen snap,
 * the split navigation, endpoint persistence and the retrieval-only chat.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createClient } from '@supabase/supabase-js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function loadLocalEnv() {
  for (const filename of ['.env.local', '.env']) {
    const file = path.join(root, filename);
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
      if (!match || process.env[match[1]] !== undefined) continue;
      let value = match[2].trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      process.env[match[1]] = value;
    }
  }
}

loadLocalEnv();

const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '').replace(
  /\/$/,
  '',
);
const supabaseSecret = process.env.SUPABASE_SECRET_KEY ?? '';
const cloudAdmin =
  supabaseUrl && supabaseSecret
    ? createClient(supabaseUrl, supabaseSecret, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      })
    : null;
const cloudTestUsers = [];

async function createCloudTestUser() {
  if (!cloudAdmin) {
    throw new Error('端到端账号测试需要 NEXT_PUBLIC_SUPABASE_URL 与 SUPABASE_SECRET_KEY（可写入 .env.local）');
  }
  const email = `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
  const password = `E2e-${Math.random().toString(36).slice(2)}-9a!`;
  const created = await cloudAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { handle: 'E2E 光标用户' },
  });
  if (created.error || !created.data.user) {
    throw new Error(`创建端到端云端账号失败：${created.error?.message ?? '未知错误'}`);
  }
  cloudTestUsers.push(created.data.user.id);
  return { id: created.data.user.id, email, password };
}

async function cleanupCloudTestUsers() {
  if (!cloudAdmin) return;
  for (const id of cloudTestUsers.splice(0)) {
    await cloudAdmin.auth.admin.deleteUser(id).catch(() => undefined);
  }
}

const shots = path.join(root, '.artifacts', 'e2e');
const PORT = process.env.E2E_PORT ?? '3311';
const base = process.env.E2E_BASE ?? `http://localhost:${PORT}`;
const nextBin = path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next');

mkdirSync(shots, { recursive: true });

let server = null;
let browser = null;
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  const mark = ok ? 'PASS' : 'FAIL';
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ''}`);
}

function check(name, condition, detail = '') {
  record(name, Boolean(condition), detail);
}

async function reachable(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(2500) });
    return response.ok;
  } catch {
    return false;
  }
}

async function ensureServer() {
  // An explicit base means the caller manages the server; never spawn one.
  if (process.env.E2E_BASE) {
    console.log(`using running server at ${base}`);
    return;
  }

  if (await reachable(base)) {
    console.log(`using running server at ${base}`);
    return;
  }

  if (!existsSync(path.join(root, '.next', 'BUILD_ID'))) {
    throw new Error('没有构建产物，先运行 npm run build');
  }

  console.log(`starting next start on ${PORT}`);
  server = spawn(process.execPath, [nextBin, 'start', '-p', PORT], {
    cwd: root,
    stdio: 'ignore',
  });

  for (let i = 0; i < 60; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    if (await reachable(base)) return;
  }
  throw new Error('服务器没有在 60 秒内就绪');
}

function stopServer() {
  if (!server) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill('SIGTERM');
  }
  server = null;
}

async function launch() {
  const choice = process.env.E2E_BROWSER?.trim();
  const channels =
    choice && choice !== 'bundled'
      ? [choice]
      : choice === 'bundled' || process.env.CI
        ? []
        : ['msedge', 'chrome'];

  for (const channel of channels) {
    try {
      const instance = await chromium.launch({ channel, headless: true });
      console.log(`browser: ${channel} ${instance.version()}`);
      return instance;
    } catch {
      // try the next installed browser
    }
  }
  const instance = await chromium.launch({ headless: true });
  console.log(`browser: bundled chromium ${instance.version()}`);
  return instance;
}

/**
 * The auth gate mounts after the auth store hydrates, so an immediate
 * `count()` can miss it. Wait for the gate (or a short timeout when the caller
 * only needs to handle a gate that should not normally be there).
 */
async function acceptGuestGate(page, timeout = 12_000) {
  const gate = page.locator('[data-auth-gate]');
  const visible = await gate
    .waitFor({ state: 'visible', timeout })
    .then(() => true)
    .catch(() => false);
  if (!visible) return false;
  await gate.getByRole('button', { name: /以访客身份继续/ }).click();
  await page.waitForTimeout(900);
  return true;
}

/**
 * When cloud test credentials are configured, sign in a confirmed Supabase
 * test user through the same auth dialog a person uses. Without them, the
 * cursor flow continues with the guest path instead of failing the whole run.
 */
async function enterWithAccount(page, email, password, timeout = 12_000) {
  const gate = page.locator('[data-auth-gate]');
  await gate.waitFor({ state: 'visible', timeout });
  await gate.getByRole('button', { name: '登录 / 注册' }).click();
  const dialog = page
    .locator('[role="dialog"]')
    .filter({ hasText: /回到织境|建立云端账号/ })
    .last();
  await dialog.waitFor({ state: 'visible', timeout: 8_000 });
  await dialog.getByRole('tab', { name: '登录', exact: true }).click();
  await dialog.locator('input[type="email"]').fill(email);
  await dialog.locator('input[type="password"]').fill(password);
  await dialog.locator('form').getByRole('button', { name: '登录', exact: true }).click();
  await gate.waitFor({ state: 'hidden', timeout });
  await page.waitForTimeout(900);
}

async function run() {
  // The curtain is rendered on the server, so the very first byte already
  // contains the skeleton rather than a half-styled document.
  const home = await fetch(base + '/');
  const html = await home.text();
  check('SSR 首帧包含骨架幕布', html.includes('boot-curtain'));
  check('骨架节点已服务端渲染', (html.match(/skeleton/g) ?? []).length > 10);
  check(
    '响应头开启跨源隔离',
    home.headers.get('cross-origin-opener-policy') === 'same-origin' &&
      home.headers.get('cross-origin-embedder-policy') === 'credentialless',
    `coop=${home.headers.get('cross-origin-opener-policy')} coep=${home.headers.get('cross-origin-embedder-policy')}`,
  );
  // Without 'wasm-unsafe-eval' every local model dies at instantiation with
  // "both async and sync fetching of the wasm failed". No page-level test
  // catches it, because nothing here downloads weights.
  const csp = home.headers.get('content-security-policy') ?? '';
  check('CSP 允许 wasm 编译', csp.includes("'wasm-unsafe-eval'"), csp.slice(0, 120));
  const scriptSrc = (csp.match(/script-src ([^;]+)/) ?? [])[1] ?? '';
  check(
    'CSP 使用 nonce 且脚本无 unsafe-inline',
    /'nonce-[^']+'/.test(scriptSrc) && !/'unsafe-inline'/.test(scriptSrc),
    scriptSrc.slice(0, 110),
  );

  browser = await launch();
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  context.setDefaultTimeout(12_000);
  context.setDefaultNavigationTimeout(25_000);
  const page = await context.newPage();

  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  await page.goto(base + '/', { waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => {
      const building =
        document.querySelector('main')?.classList.contains('intro-chrome-building') ?? false;
      const cover = document.querySelector('.pager-slide [data-cover] h1');
      return (
        !building &&
        Boolean(cover) &&
        cover.checkVisibility() &&
        (cover.textContent ?? '').includes('LOOM SCAPE')
      );
    },
    null,
    { timeout: 25_000 },
  );
  check('首页导航和首屏内容绘制完成', true);
  const introBuild = await page.evaluate(() => {
    const cover = document.querySelector('.pager-slide [data-cover] h1');
    return {
      coverVisible: Boolean(cover?.checkVisibility()),
      chromeStatic: Array.from(document.querySelectorAll('[data-intro-chrome]')).every(
        (node) => Number(getComputedStyle(node).opacity) > 0.99,
      ),
      chromeBuilding:
        document.querySelector('main')?.classList.contains('intro-chrome-building') ?? false,
      boxes: document.querySelectorAll('.weave-marquee').length,
      cursors: document.querySelectorAll('.weave-cursor').length,
      aiCursorVisible: Array.from(document.querySelectorAll('.ai-cursor, .cursor-mode-pointer')).some(
        (node) => Number(getComputedStyle(node).opacity) > 0.01,
      ),
      h1Visible: Boolean(document.querySelector('h1')?.checkVisibility()),
    };
  });
  check(
    '首页无光标画框，正文直接显示',
    introBuild.chromeStatic &&
      !introBuild.chromeBuilding &&
      introBuild.coverVisible &&
      introBuild.boxes === 0 &&
      introBuild.cursors === 0 &&
      introBuild.aiCursorVisible &&
      introBuild.h1Visible,
    `static=${introBuild.chromeStatic} building=${introBuild.chromeBuilding} cover=${introBuild.coverVisible} boxes=${introBuild.boxes} cursors=${introBuild.cursors} ai=${introBuild.aiCursorVisible}`,
  );
  await page.waitForTimeout(400);

  const heroVisible = await page.locator('h1').first().isVisible();
  check('首屏渲染完成', heroVisible);
  await page.screenshot({ path: path.join(shots, '01-intro.png') });

  // The intro pager must be reachable from both the top tabs and the bottom
  // arrows/dots, not only by wheel gestures.
  const introIndex = () =>
    page
      .locator('[data-intro-index]')
      .getAttribute('data-intro-index')
      .then((value) => Number(value ?? -1));
  check('介绍页初始分区', (await introIndex()) === 0, `index=${await introIndex()}`);

  const topNav = await page.evaluate(() => {
    const nav = document.querySelector('header nav[data-spotlight]');
    return {
      spotlight: Boolean(nav),
      ring: Boolean(nav?.querySelector('.spotlight-ring')),
      buttons: nav?.querySelectorAll('button').length ?? 0,
    };
  });
  check(
    '首页顶部导航带卡片追光',
    topNav.spotlight && topNav.ring && topNav.buttons >= 5,
    JSON.stringify(topNav),
  );
  const topNavButton = page.locator('header nav[data-spotlight] button').first();
  const topNavBox = await topNavButton.boundingBox();
  if (topNavBox) {
    await page.mouse.move(
      topNavBox.x + topNavBox.width * 0.8,
      topNavBox.y + topNavBox.height * 0.8,
    );
    await page.waitForTimeout(180);
  }
  const topNavMagnetic = await page.evaluate(() =>
    Array.from(document.querySelectorAll('header nav[data-spotlight] button')).some(
      (button) => Boolean(button.style.transform),
    ),
  );
  check('首页顶部导航按钮可磁吸', topNavMagnetic);

  const tourCategories = await Promise.all(
    ['创作', '对话', '社交', '光标'].map((label) =>
      page.getByRole('button', { name: label, exact: true }).count(),
    ),
  );
  check(
    '首页后四屏为创作、对话、社交、光标',
    tourCategories.every((count) => count === 1) &&
      (await page.getByRole('button', { name: '底座', exact: true }).count()) === 0,
    JSON.stringify(tourCategories),
  );

  await page.getByRole('button', { name: '对话', exact: true }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-intro-index]')?.getAttribute('data-intro-index') === '2',
  );
  check('介绍页顶部导航可点击', (await introIndex()) === 2);
  check(
    '底栏非末页不显示进入工作台',
    (await page.locator('[data-intro-chrome="pager"]').getByRole('button', { name: /进入工作台/ }).count()) === 0,
  );

  // The cover is slide 0, so the tour now sits at 1–4. "对话" is the third
  // section (index 2); the arrows must move relative to that, not to the cover.
  await page.getByRole('button', { name: '下一页' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-intro-index]')?.getAttribute('data-intro-index') === '3',
  );
  check('介绍页下一页可点击', (await introIndex()) === 3);

  await page.getByRole('button', { name: '上一页' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-intro-index]')?.getAttribute('data-intro-index') === '2',
  );
  check('介绍页上一页可点击', (await introIndex()) === 2);

  await page.getByRole('button', { name: '前往光标' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-intro-index]')?.getAttribute('data-intro-index') === '4',
  );
  check('介绍页底部分页点可点击', (await introIndex()) === 4);
  check(
    '底栏最后一页显示进入工作台',
    (await page.locator('[data-intro-chrome="pager"]').getByRole('button', { name: /进入工作台/ }).count()) === 1,
  );

  await page.getByRole('button', { name: '前往首页' }).click();
  await page.waitForFunction(
    () => document.querySelector('[data-intro-index]')?.getAttribute('data-intro-index') === '0',
  );
  check('介绍页可回到首屏', (await introIndex()) === 0);

  // Entering the workspace is a vertical snap. A fresh visitor must first pass
  // the homepage auth dialog; a returning guest goes straight through.
  await page.getByRole('button', { name: /进入工作台/ }).first().click();
  const modalGuest = page
    .locator('[role="dialog"]')
    .getByRole('button', { name: /以访客身份继续/ });
  const dialogShown = await modalGuest
    .waitFor({ state: 'visible', timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  if (dialogShown) {
    await modalGuest.click();
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(1200);

  const snap = await page.evaluate(() => {
    const root = document.querySelector('div.snap-y');
    return {
      top: root ? Math.round(root.scrollTop) : -1,
      height: window.innerHeight,
      path: window.location.pathname,
    };
  });
  check(
    '进入工作台吸附到第二屏',
    Math.abs(snap.top - snap.height) <= 4,
    `scrollTop=${snap.top} viewport=${snap.height}`,
  );
  check('吸附不改路由', snap.path === '/', snap.path);

  // The AI cursor is available to the guest identity as well; the shared auth
  // dialog is the only gate, not a cloud-only requirement.
  await page.keyboard.press('Alt+Shift+K');
  const guestCursorMenu = page.locator('.cursor-mode-menu');
  await guestCursorMenu.waitFor({ state: 'visible', timeout: 8_000 });
  const guestCursor = {
    gate: await guestCursorMenu.locator('.cursor-mode-auth').count(),
    composer: await guestCursorMenu.locator('.cursor-mode-menu__composer input').count(),
  };
  check(
    '访客也能使用 AI 光标',
    guestCursor.gate === 0 && guestCursor.composer === 1,
    JSON.stringify(guestCursor),
  );
  await guestCursorMenu.getByRole('button', { name: '关闭 AI 菜单' }).click();
  await guestCursorMenu.waitFor({ state: 'hidden', timeout: 5_000 });

  // Desktop navigation is a real rail; the compact dock is the phone
  // pattern and is checked in the mobile pass below.
  const nav = await page.evaluate(() => {
    const rail = document.querySelector('[data-shell-nav]');
    const box = rail?.getBoundingClientRect();
    return {
      aside: document.querySelectorAll('[data-shell-nav]').length,
      links: document.querySelectorAll('[data-shell-nav] nav a').length,
      cursorMemory: Boolean(document.querySelector('[data-shell-nav] a[href="/studio/cursor-memory"]')),
      railVisible: Boolean(box && box.width > 200 && box.right <= window.innerWidth + 1),
      header: Boolean(document.querySelector('header')),
    };
  });
  check('桌面侧栏存在且在视口内', nav.aside === 1 && nav.railVisible, `aside=${nav.aside}`);
  check('侧栏有八个入口', nav.links === 8, `links=${nav.links}`);
  check('日常导航包含光标记忆', nav.cursorMemory);
  check('顶部栏存在', nav.header);
  await page.screenshot({ path: path.join(shots, '02-workspace.png') });

  // Black-box click pass over the overview: the continue card and the four
  // workbench shortcuts must actually navigate, not just render as links.
  await page.locator('[data-overview="continue"] a[data-overview-link="continue"]').first().click();
  await page.waitForURL('**/studio/create**', { timeout: 8_000 });
  check('总览继续入口可点击', page.url().includes('/studio/create'), page.url());

  // Seed one project through IndexedDB, then verify the data-driven "continue"
  // card chooses the matching tool tab — not just the generic create route.
  // The main flow reaches the workspace as a guest; if the gate is still up
  // (fresh profile), accept it before looking for an owner id.
  await acceptGuestGate(page, 1_000);
  await page.waitForFunction(
    () => Boolean(document.querySelector('[data-user-id]')?.getAttribute('data-user-id')),
    null,
    { timeout: 10_000 },
  );
  const seeded = await page.evaluate(async () => {
    const owner = document.querySelector('[data-user-id]')?.getAttribute('data-user-id') ?? '';
    if (!owner) return false;
    return await new Promise((resolve) => {
      const request = indexedDB.open('loomscape');
      request.onsuccess = () => {
        try {
          const tx = request.result.transaction('projects', 'readwrite');
          tx.objectStore('projects').put({
            id: 'e2e-overview-image',
            owner,
            kind: 'image',
            title: 'E2E 封面稿',
            summary: '总览继续入口的夹具',
            payload: {},
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      };
      request.onerror = () => resolve(false);
    });
  });
  await page.goto(base + '/#workspace', { waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => (document.querySelector('[data-overview="continue"]')?.textContent ?? '').includes('E2E 封面稿'),
    null,
    { timeout: 10_000 },
  );
  await page.locator('[data-overview-link="continue"]').click();
  await page.waitForURL('**/studio/create?tab=image**', { timeout: 8_000 });
  check(
    '总览继续上次指向对应工具',
    seeded && page.url().includes('tab=image'),
    `seeded=${seeded} url=${page.url()}`,
  );

  const overviewTargets = [
    ['01', '/studio/create'],
    ['02', '/studio/chat'],
    ['03', '/studio/social'],
    ['04', '/studio/settings'],
  ];
  let overviewClicks = 0;
  const failedOverview = [];
  for (const [index, route] of overviewTargets) {
    await page.goto(base + '/#workspace', { waitUntil: 'networkidle' });
    // The overview tiles were removed as duplicates of the rail; drive the rail.
    const rail = page.locator(`[data-shell-nav] nav a[href="${route}"]`).first();
    await rail.waitFor({ timeout: 10_000 });
    await rail.click();
    try {
      await page.waitForURL('**' + route + '**', { timeout: 8_000 });
      overviewClicks += 1;
    } catch {
      failedOverview.push(`${index}→${route}`);
    }
  }
  check(
    '左侧导航可切换工作台',
    overviewClicks === 4,
    failedOverview.length ? failedOverview.join(' | ') : `ok=${overviewClicks}`,
  );

  // The rail is a second, always-present navigation surface. Walk all four
  // workbenches through it so a client-side transition cannot silently break.
  const rail = page.locator('[data-shell-nav] nav');
  const railTargets = [
    ['创作', '/studio/create', '创作'],
    ['对话', '/studio/chat', '对话'],
    ['光标记忆', '/studio/cursor-memory', '光标记忆'],
    ['社交', '/studio/social', '协作与社交'],
    ['设置', '/studio/settings', '设置'],
  ];
  let railClicks = 0;
  for (const [label, route, title] of railTargets) {
    await rail.getByRole('link', { name: label, exact: true }).click();
    await page.waitForURL((url) => url.pathname === route, { timeout: 8_000 });
    // The URL changes before the route content commits. Wait for the page's
    // own title before clicking again, otherwise a click can interrupt the
    // previous transition and leave the chrome on an older workbench.
    await page.waitForFunction(
      (expected) =>
        Array.from(document.querySelectorAll('[data-studio-title]')).some(
          (node) => (node.textContent ?? '').trim() === expected,
        ),
      title,
      { timeout: 8_000 },
    );
    railClicks += 1;
  }
  check('桌面侧栏点击跳转', railClicks === 5, `ok=${railClicks}`);

  // Returning to the overview must stay inside /studio; it must not load the
  // homepage just to show its boot skeleton again.
  await page.locator('[data-shell-nav] nav a[href="/studio"]').first().click();
  await page.waitForURL((url) => url.pathname === '/studio', { timeout: 8_000 });
  // The title is published by an effect, so on a cold dev compile it can trail
  // the navigation by a few hundred ms. Wait for the property we assert rather
  // than a fixed delay; the assertion itself is unchanged.
  // Two slots exist (desktop bar + mobile header) and the crossfade keeps the
  // outgoing one alive for a beat, so read all of them instead of the first.
  await page
    .waitForFunction(
      () =>
        Array.from(document.querySelectorAll('[data-studio-title]')).some((node) =>
          (node.textContent ?? '').includes('访客'),
        ),
      null,
      { timeout: 5_000 },
    )
    .catch(() => undefined);
  const overviewReturn = await page.evaluate(() => ({
    boot: document.querySelectorAll('.boot-curtain').length,
    title: Array.from(document.querySelectorAll('[data-studio-title]'))
      .map((node) => node.textContent?.trim() ?? '')
      .join(' | '),
  }));
  check(
    '总览不再显示首页骨架屏',
    overviewReturn.boot === 0 && overviewReturn.title.includes('访客'),
    JSON.stringify(overviewReturn),
  );

  // Regression for the reported DataError: saving an endpoint used to fail
  // because the store expected an `id` that endpoints never had.
  await page.goto(base + '/studio/settings', { waitUntil: 'networkidle' });
  await page.waitForTimeout(800);

  const settingsCleanup = await page.evaluate(() => ({
    folderEvalLinks: document.querySelectorAll('a[href="/studio/settings/eval"]').length,
    logoutButtons: document.querySelectorAll('button[aria-label="退出登录"]').length,
    paletteCurrentCopy: document.body.innerText.includes('当前使用'),
    paletteSwitchCopy: document.body.innerText.includes('切换后立即生效并保存在这台设备'),
    cursorSettings: Boolean(document.getElementById('cursor')),
    cursorPageLink: document.querySelectorAll('a[href="/studio/cursor-memory"]').length,
  }));
  check('设置页右上角不重复显示模型评测按钮', settingsCleanup.folderEvalLinks === 1, `links=${settingsCleanup.folderEvalLinks}`);
  check('工作台只保留一个退出登录按钮', settingsCleanup.logoutButtons === 1, `buttons=${settingsCleanup.logoutButtons}`);
  check(
    '设置页提供 AI 光标设置与记忆入口',
    settingsCleanup.cursorSettings && settingsCleanup.cursorPageLink > 0,
    JSON.stringify({ cursor: settingsCleanup.cursorSettings, memoryLinks: settingsCleanup.cursorPageLink }),
  );
  check(
    '设置页不再显示色卡当前使用小字',
    !settingsCleanup.paletteCurrentCopy && !settingsCleanup.paletteSwitchCopy,
    JSON.stringify(settingsCleanup),
  );

  const directoryType = await page.evaluate(() => {
    const nav = document.querySelector('nav[aria-label="设置分区"]');
    const group = nav
      ? Array.from(nav.querySelectorAll('p')).find((node) =>
          (node.textContent ?? '').includes('模型与连接'),
        )
      : null;
    const item = nav
      ? Array.from(nav.querySelectorAll('button')).find((node) =>
          (node.textContent ?? '').includes('模型通道'),
        )
      : null;
    return {
      group: group ? Number.parseFloat(getComputedStyle(group).fontSize) : 0,
      item: item ? Number.parseFloat(getComputedStyle(item).fontSize) : 0,
    };
  });
  check(
    '设置目录标题与条目字号已放大',
    directoryType.group >= 14.5 && directoryType.item >= 13 && directoryType.group > directoryType.item,
    JSON.stringify(directoryType),
  );

  const channelTabs = page.locator('#endpoints [role="tablist"]');
  const visionTab = channelTabs.getByRole('tab', { name: '视觉', exact: true });
  await visionTab.click();
  await page.waitForTimeout(350);
  const visionDefaults = await page.evaluate(() => {
    const panel = document.querySelector('#endpoint-panel-vision');
    const selects = panel ? Array.from(panel.querySelectorAll('select')) : [];
    return {
      preset:
        selects.find((select) => select.getAttribute('aria-label') === '选择服务商')?.value ?? '',
      model: selects.find((select) => select.getAttribute('aria-label') === '选择模型')?.value ?? '',
    };
  });
  check(
    '模型通道提供 SiliconFlow 视觉模型',
    visionDefaults.preset === 'siliconflow-vision' &&
      visionDefaults.model === 'PaddlePaddle/PaddleOCR-VL-1.5',
    JSON.stringify(visionDefaults),
  );
  const textTab = channelTabs.getByRole('tab', { name: '文本', exact: true });
  await textTab.click();
  await page.waitForTimeout(350);

  const textPanel = page.locator('#endpoint-panel-text');
  const provider = textPanel.locator('select[aria-label="选择服务商"]');
  await provider.selectOption({ label: 'DeepSeek' });
  await page.waitForTimeout(300);
  await textPanel.locator('input[type="password"]').fill('sk-e2e-test-key-1234');
  await textPanel.getByRole('button', { name: '保存', exact: true }).click();
  await page.waitForTimeout(900);

  const toastText = await page
    .locator('body')
    .innerText()
    .then((text) => text.includes('已保存'));
  check('端点保存有成功提示', toastText);

  const stored = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const request = indexedDB.open('loomscape');
        request.onsuccess = () => {
          const db = request.result;
          const tx = db.transaction('providers', 'readonly');
          const rows = tx.objectStore('providers').getAll();
          rows.onsuccess = () =>
            resolve(
              rows.result.map((row) => ({
                channel: row.channel,
                model: row.model,
                hasId: Object.prototype.hasOwnProperty.call(row, 'id'),
              })),
            );
          rows.onerror = () => resolve([]);
        };
        request.onerror = () => resolve([]);
      }),
  );
  const textRow = Array.isArray(stored) ? stored.find((row) => row.channel === 'text') : null;
  check('端点写入 IndexedDB 且以 channel 为键', Boolean(textRow), JSON.stringify(stored));
  check('记录不再依赖不存在的 id', textRow ? !textRow.hasId : false);

  // The segmented controls are the only way to switch engine, retrieval and
  // scheduling; mouse-only would strand anyone driving by keyboard.
  const scheduleTabs = page.locator('#scheduling [role="tablist"]');
  await scheduleTabs.locator('[role="tab"]').first().focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(250);
  const afterRight = await scheduleTabs
    .locator('[role="tab"]')
    .evaluateAll((nodes) => nodes.findIndex((node) => node.getAttribute('aria-selected') === 'true'));
  check('分段控件支持方向键', afterRight === 1, `index=${afterRight}`);
  // Put the profile back so later steps start from 均衡.
  await page.keyboard.press('ArrowLeft');
  await page.waitForTimeout(200);

  const dataError = errors.some((line) => /DataError|key path/i.test(line));
  check('保存过程没有 DataError', !dataError, errors.find((line) => /DataError/i.test(line)) ?? '');

  const isolation = await page.evaluate(() => ({
    isolated: globalThis.crossOriginIsolated === true,
    shared: typeof SharedArrayBuffer === 'function',
    cores: navigator.hardwareConcurrency ?? 0,
  }));
  check(
    '页面已跨源隔离且可用 SharedArrayBuffer',
    isolation.isolated && isolation.shared,
    `cores=${isolation.cores}`,
  );

  const sourceTabs = page.locator('#engine [role="tablist"]');
  const foldedUi = await page.evaluate(() => ({
    localModels: document.querySelectorAll('#models [data-model]').length,
    textTab: Array.from(document.querySelectorAll('#endpoints [role="tab"]')).some(
      (node) => (node.textContent ?? '').trim() === '文本',
    ),
    foldedNote: document.querySelector('#models')?.innerText.includes('本地模型库已折叠') ?? false,
  }));
  check(
    'API 模式折叠本地模型库',
    foldedUi.localModels === 0 && foldedUi.foldedNote && foldedUi.textTab,
    JSON.stringify(foldedUi),
  );

  await sourceTabs.nth(0).getByRole('tab', { name: '本地模型', exact: true }).click();
  await page.waitForTimeout(350);
  await sourceTabs.nth(1).getByRole('tab', { name: '本地', exact: true }).click();
  await page.waitForTimeout(350);
  const localUi = await page.evaluate(() => ({
    localModels: document.querySelectorAll('#models [data-model]').length,
    textTab: Array.from(document.querySelectorAll('#endpoints [role="tab"]')).some(
      (node) => (node.textContent ?? '').trim() === '文本',
    ),
  }));
  check(
    '本地模式展开本地模型并折叠 API 通道',
    localUi.localModels > 0 && !localUi.textTab,
    JSON.stringify(localUi),
  );

  const engineUi = await page.evaluate(() => {
    const text = document.body.innerText;
    const buttons = Array.from(document.querySelectorAll('button'))
      .map((button) => button.innerText.trim())
      .filter(Boolean);
    return {
      resident: text.includes('内存中'),
      idle: text.includes('内存中') && text.includes('无'),
      setCurrent: text.includes('设为当前'),
      loadButtons: buttons.filter((label) => /^(加载|下载并加载)$/.test(label)).length,
      threads: /\d+ 线程/.test(text),
      cachedLabel: text.includes('已缓存'),
      headerHook: document.querySelector('header')?.hasAttribute('data-loading-model') ?? false,
    };
  });
  check('本地模型区显示驻留状态', engineUi.resident && engineUi.idle);
  check('已移除「设为当前」', !engineUi.setCurrent);
  check('每个本地模型都有加载入口', engineUi.loadButtons >= 3, `buttons=${engineUi.loadButtons}`);
  check('显示 WASM 线程数', engineUi.threads);
  check('不再使用「已缓存」文案', !engineUi.cachedLabel);
  check('顶栏挂了加载进度', engineUi.headerHook);

  // fp32 for these repos is a 0.6MB graph plus a 2.1GB external-data blob,
  // past the size one Response can hold — WebGPU has to ask for fp16 instead.
  const backendSelect = page.locator('select').filter({ hasText: 'WebGPU' }).first();
  await backendSelect.selectOption('webgpu');
  await page.waitForTimeout(400);
  const gpuText = await page.locator('[data-model="bge-m3"]').innerText();
  check('WebGPU 请求 fp16 而不是 fp32', /· fp16/.test(gpuText) && !/fp32/.test(gpuText), gpuText.replace(/\n+/g, ' | ').slice(0, 90));
  const gpuSize = /约 ([\d.]+) (MB|GB)/.exec(gpuText);
  check('WebGPU 体积按 fp16 计', gpuSize?.[2] === 'GB', gpuSize?.[0] ?? '—');
  await backendSelect.selectOption('auto');
  await page.waitForTimeout(300);
  const cpuText = await page.locator('[data-model="bge-m3"]').innerText();
  check('WASM 体积按 int8 计', /543\.0 MB · int8/.test(cpuText), cpuText.replace(/\n+/g, ' | ').slice(0, 90));

  await sourceTabs.nth(0).getByRole('tab', { name: '云端 API', exact: true }).click();
  await page.waitForTimeout(300);
  await sourceTabs.nth(1).getByRole('tab', { name: '哈希', exact: true }).click();
  await page.waitForTimeout(300);

  // The text workbench reads its engine from settings only.
  await page.goto(base + '/studio/text', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  const textWorkbench = await page.evaluate(() => ({
    selects: document.querySelectorAll('select').length,
    hint: document.body.innerText.includes('在设置中更换'),
    engine: document.body.innerText.includes('云端 · deepseek-flash'),
  }));
  check('文本台没有引擎选择器', textWorkbench.selects === 0, `selects=${textWorkbench.selects}`);
  check('文本台指向设置页', textWorkbench.hint);
  check('文本台跟随设置中的模型', textWorkbench.engine);

  await page.goto(base + '/studio/timeline', { waitUntil: 'networkidle' });
  await page.waitForFunction(
    () => document.querySelector('[data-timeline]')?.getAttribute('data-timeline-ready') === 'true',
    null,
    { timeout: 10_000 },
  );
  await page.getByText('E2E 封面稿', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: '删除 E2E 封面稿' }).first().click();
  const deleteDialog = page.getByRole('dialog').filter({ hasText: '删除作品' });
  await deleteDialog.getByRole('button', { name: '删除', exact: true }).click();
  await page.waitForFunction(
    () => !document.body.innerText.includes('E2E 封面稿'),
    null,
    { timeout: 10_000 },
  );
  check('时间线可删除本机作品', !(await page.locator('body').innerText()).includes('E2E 封面稿'));

  // Chat without credentials, in a fresh context: saving a key above would
  // send the request down the cloud path instead.
  await context.close();
  const ragContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  ragContext.setDefaultTimeout(12_000);
  ragContext.setDefaultNavigationTimeout(25_000);
  const rag = await ragContext.newPage();
  await rag.goto(base + '/studio/chat', { waitUntil: 'networkidle' });
  await rag.waitForTimeout(800);
  await acceptGuestGate(rag);

  const engineLine = await rag.locator('body').innerText();
  check('未配置端点时引擎显示未配置', engineLine.includes('云端 · 未配置'));

  await rag.locator('input[placeholder^="资料标题"]').fill('旧书店营业时间');
  await rag
    .locator('textarea[placeholder^="粘贴需要记住的内容"]')
    .fill('这家旧书店只在夜里营业，晚上十点开门，凌晨两点关门。店里的灯是暖色的，书架是旧木头。');
  await rag.getByRole('button', { name: '入库' }).click();
  await rag.waitForTimeout(1200);
  check('知识库入库成功', (await rag.locator('body').innerText()).includes('旧书店营业时间'));

  await rag.locator('textarea[placeholder^="回车发送"]').fill('旧书店几点关门？');
  await rag.locator('textarea[placeholder^="回车发送"]').press('Enter');

  await rag
    .waitForFunction(
      () => {
        const text = document.body.innerText;
        return text.includes('检索结果') || text.includes('没有找到相关片段');
      },
      null,
      { timeout: 20_000 },
    )
    .catch(() => undefined);

  const chat = await rag.evaluate(() => {
    const text = document.body.innerText;
    return {
      answered: text.includes('检索结果'),
      cites: /\[\d\]/.test(text),
      sources: text.includes('条来源'),
      mode: /retrieval only/i.test(text),
      empty: text.includes('没有找到相关片段'),
    };
  });
  check('对话返回检索结果', chat.answered, chat.empty ? '检索为空' : '');
  check('回答带引用编号', chat.cites);
  check('来源列表可见', chat.sources);
  check('未配置模型时标注 retrieval only', chat.mode);
  const recallDetails = await rag.locator('details').filter({ hasText: '检索链路' }).textContent();
  check(
    '检索链路显示最近一次命中',
    Boolean(recallDetails?.includes('最近一次') && recallDetails.includes('候选')),
  );
  await rag.screenshot({ path: path.join(shots, '03-chat.png'), fullPage: false });

  // The transcript used to live only in React state, so a reload lost it.
  await rag.reload({ waitUntil: 'domcontentloaded' });
  await rag.waitForTimeout(2200);
  const kept = await rag.evaluate(() => ({
    text: document.querySelector('main .overflow-y-auto')?.textContent ?? '',
    sessions: document.querySelectorAll('ul li[data-session]').length,
  }));
  check('刷新后对话仍在', kept.text.includes('旧书店几点关门？'), `len=${kept.text.length}`);
  check('会话列表保留一条', kept.sessions === 1, `rows=${kept.sessions}`);

  // Re-creating a guest must work. The users store has a unique index on
  // `email`; guests used to be written with email: '', so the second guest hit
  // a ConstraintError and the UI could only say 无法创建访客会话.
  const uidOf = () =>
    rag.evaluate(() => document.querySelector('[data-uid]')?.getAttribute('data-uid') ?? '');
  const beforeGuest = await uidOf();
  await rag.locator('button[aria-label="退出登录"]').first().click();
  await rag.waitForTimeout(500);
  await rag.locator('[data-auth-gate]').getByRole('button', { name: /以访客身份继续/ }).click();
  await rag.waitForTimeout(1200);

  const guestState = await rag.evaluate(() => ({
    gate: document.querySelectorAll('[data-auth-gate]').length,
    refused: document.body.innerText.includes('无法创建访客会话'),
  }));
  const afterGuest = await uidOf();
  check(
    '退出后能再次以访客身份进入',
    guestState.gate === 0 && !guestState.refused && afterGuest !== beforeGuest,
    `gate=${guestState.gate} refused=${guestState.refused} uid=${afterGuest}`,
  );

  await ragContext.close();

  // Mobile pass.
  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  mobile.setDefaultTimeout(12_000);
  mobile.setDefaultNavigationTimeout(25_000);
  const small = await mobile.newPage();
  await small.goto(base + '/#workspace', { waitUntil: 'networkidle' });
  await small.waitForTimeout(1400);

  const mobileMetrics = await small.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    dock: Boolean(document.querySelector('footer nav')),
    dockLinks: document.querySelectorAll('footer nav a').length,
    moreButton: Boolean(document.querySelector('footer nav button[aria-haspopup="dialog"]')),
    dockHeight: document.querySelector('footer nav')?.getBoundingClientRect().height ?? 0,
    top: Math.round(document.querySelector('div.snap-y')?.scrollTop ?? -1),
  }));
  check('移动端无横向溢出', mobileMetrics.overflow <= 1, `overflow=${mobileMetrics.overflow}`);
  check(
    '移动端底部坞可见',
    mobileMetrics.dock && mobileMetrics.dockHeight > 20,
    `dock=${mobileMetrics.dock}`,
  );
  check(
    '移动端底部坞有四个日常入口和更多',
    mobileMetrics.dockLinks === 4 && mobileMetrics.moreButton,
    `links=${mobileMetrics.dockLinks} more=${mobileMetrics.moreButton}`,
  );
  check('移动端深链落在工作台', mobileMetrics.top > 100, `scrollTop=${mobileMetrics.top}`);
  await small.screenshot({ path: path.join(shots, '04-mobile.png') });

  // The bottom dock is the only navigation surface on phones; click all the
  // way around it instead of merely counting links.
  const mobileDock = small.locator('footer nav');
  const dockTargets = [
    ['创作', '/studio/create'],
    ['对话', '/studio/chat'],
    ['时间线', '/studio/timeline'],
    ['总览', '/studio'],
  ];
  let dockClicks = 0;
  for (const [label, route] of dockTargets) {
    await mobileDock.getByRole('link', { name: label, exact: true }).click();
    await small.waitForURL((url) => url.pathname === route, { timeout: 8_000 });
    await small.waitForTimeout(300);
    dockClicks += 1;
  }
  check('移动端底部坞点击跳转', dockClicks === 4, `ok=${dockClicks}`);

  await mobileDock.getByRole('button', { name: '更多导航' }).click();
  const moreDialog = small.getByRole('dialog', { name: '更多' });
  await moreDialog.waitFor({ state: 'visible', timeout: 5_000 });
  await moreDialog.getByRole('link', { name: '设置', exact: true }).click();
  await small.waitForURL('**/studio/settings', { timeout: 8_000 });
  check('移动端更多菜单可进入设置', small.url().includes('/studio/settings'), small.url());

  await small.goto(base + '/studio/chat', { waitUntil: 'networkidle' });
  await small.waitForTimeout(900);
  const mobileChat = await small.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  check('移动端对话页无横向溢出', mobileChat <= 1, `overflow=${mobileChat}`);
  await small.screenshot({ path: path.join(shots, '05-mobile-chat.png') });

  await mobile.close();

  // P0-3: locking the vault must clear the decrypted key from the endpoint
  // store and leave the chat page a way back to the passphrase field, instead
  // of quietly falling back to "未配置" (or, worse, using the stale key).
  const vaultContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  vaultContext.setDefaultTimeout(12_000);
  vaultContext.setDefaultNavigationTimeout(25_000);
  const vaultPage = await vaultContext.newPage();
  vaultPage.on('pageerror', (error) => errors.push(`vault pageerror: ${error.message}`));
  vaultPage.on('console', (message) => {
    if (message.type() === 'error') errors.push(`vault console: ${message.text()}`);
  });

  await vaultPage.goto(base + '/studio/settings', { waitUntil: 'networkidle' });
  await vaultPage.waitForTimeout(800);
  await acceptGuestGate(vaultPage);
  await vaultPage.locator('input[type="password"]').first().fill('sk-vault-e2e-key-1234');
  await vaultPage
    .locator('#endpoint-panel-text')
    .getByRole('button', { name: '保存', exact: true })
    .click();
  await vaultPage.waitForTimeout(900);

  await vaultPage.locator('input[aria-label="保险箱口令"]').fill('correct horse battery');
  await vaultPage.getByRole('button', { name: '启用', exact: true }).click();
  await vaultPage.waitForTimeout(1200);
  await vaultPage.getByRole('button', { name: '锁定', exact: true }).click();
  await vaultPage.waitForTimeout(800);

  await vaultPage.goto(base + '/studio/chat', { waitUntil: 'networkidle' });
  await vaultPage.waitForTimeout(900);
  const lockedUi = await vaultPage.evaluate(() => ({
    label: document.body.innerText.includes('云端 · 密钥保险箱已锁定'),
    notice: Boolean(document.querySelector('[data-vault-locked="true"]')),
    unlock: Array.from(document.querySelectorAll('a')).some(
      (anchor) =>
        anchor.textContent?.trim() === '去解锁' &&
        anchor.getAttribute('href') === '/studio/settings#vault',
    ),
  }));
  check('锁定后对话页标出待解锁', lockedUi.label && lockedUi.notice, JSON.stringify(lockedUi));
  check('锁定后给出解锁入口', lockedUi.unlock);

  const composer = vaultPage.locator('textarea[placeholder^="回车发送"]');
  await composer.fill('锁定时还能发吗？');
  await composer.press('Enter');
  await vaultPage.waitForTimeout(400);
  const blocked = await vaultPage.evaluate(() => ({
    kept: document.querySelector('textarea[placeholder^="回车发送"]')?.value ?? '',
    toast: document.body.innerText.includes('密钥保险箱已锁定'),
  }));
  check(
    '锁定态发送被拦下并保留草稿',
    blocked.kept === '锁定时还能发吗？' && blocked.toast,
    JSON.stringify(blocked),
  );

  await vaultPage.getByRole('link', { name: '去解锁' }).click();
  await vaultPage.waitForTimeout(700);
  const jumped = await vaultPage.evaluate(() => {
    const panel = document.querySelector('#vault');
    const box = panel?.getBoundingClientRect();
    return {
      hash: window.location.hash,
      panel: Boolean(panel),
      visible: Boolean(box && box.top >= -1 && box.top < window.innerHeight),
    };
  });
  check(
    '解锁入口跳到保险箱',
    jumped.hash === '#vault' && jumped.panel && jumped.visible,
    JSON.stringify(jumped),
  );
  await vaultPage.screenshot({ path: path.join(shots, '06-vault-locked.png') });

  await vaultContext.close();

  // AI cursor mode: native cursor hidden, shake opens the in-page menu,
  // highlight stays on the current spread, keyboard is a full alternative,
  // and Escape restores the native pointer.
  const cursorContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  cursorContext.setDefaultTimeout(12_000);
  const cursorPage = await cursorContext.newPage();
  cursorPage.on('pageerror', (error) => errors.push(`cursor pageerror: ${error.message}`));
  cursorPage.on('console', (message) => {
    if (message.type() === 'error') errors.push(`cursor console: ${message.text()}`);
  });
  await cursorPage.goto(base + '/studio', { waitUntil: 'networkidle' });
  const cloudUser = cloudAdmin ? await createCloudTestUser() : null;
  if (cloudUser) {
    await enterWithAccount(cursorPage, cloudUser.email, cloudUser.password);
  } else {
    await acceptGuestGate(cursorPage);
  }
  await cursorPage.goto(base + '/', { waitUntil: 'domcontentloaded' });
  // A hard reload guarantees a fresh mount: the pointer preference is read once
  // in an effect, and an in-page navigation can leave it at its initial value.
  await cursorPage.reload({ waitUntil: 'domcontentloaded' });
  await cursorPage.waitForFunction(
    () => {
      const cover = document.querySelector('.pager-slide [data-cover] h1');
      return (
        Boolean(cover?.checkVisibility()) &&
        !document.querySelector('main')?.classList.contains('intro-chrome-building')
      );
    },
    null,
    { timeout: 25_000 },
  );
  await cursorPage.waitForTimeout(300);
  const cursorInitial = await cursorPage.evaluate(() => ({
    mode: document.documentElement.classList.contains('cursor-ai-mode'),
    pointer: document.querySelector('.cursor-mode-pointer')?.classList.contains('is-visible'),
    cursor: getComputedStyle(document.body).cursor,
    pill: Boolean(document.querySelector('.cursor-mode-pill')),
  }));
  check(
    'AI 光标模式默认开启并隐藏原生鼠标',
    cursorInitial.mode && cursorInitial.pointer && cursorInitial.cursor === 'none' && !cursorInitial.pill,
    JSON.stringify(cursorInitial),
  );

  await cursorPage.mouse.move(420, 440);
  await cursorPage.mouse.move(920, 440);
  await cursorPage.waitForTimeout(20);
  const motionState = await cursorPage.evaluate(() => {
    const cursor = document.querySelector('.cursor-mode-pointer');
    const style = cursor ? getComputedStyle(cursor) : null;
    const box = cursor?.getBoundingClientRect();
    return {
      offset: Number.parseFloat(style?.getPropertyValue('--cursor-offset') || '0'),
      x: box?.x ?? 0,
      tail: Boolean(document.querySelector('.cursor-mode-pointer__tail')),
    };
  });
  check(
    '划动时光标往反方向偏移',
    !motionState.tail && motionState.offset > 0 && motionState.offset <= 4.1 && motionState.x < 919.5,
    JSON.stringify(motionState),
  );
  await cursorPage.waitForTimeout(160);
  const motionSettled = await cursorPage.evaluate(() => {
    const cursor = document.querySelector('.cursor-mode-pointer');
    const box = cursor?.getBoundingClientRect();
    return {
      offset: Number.parseFloat(
        cursor ? getComputedStyle(cursor).getPropertyValue('--cursor-offset') || '0' : '0',
      ),
      x: box?.x ?? 0,
    };
  });
  check(
    '停下后立即对齐且不再晃动',
    motionSettled.offset === 0 && Math.abs(motionSettled.x - 920) < 0.75,
    JSON.stringify(motionSettled),
  );

  await cursorPage.mouse.move(700, 380);
  // The cursor has to dwell for 0.3 seconds before the shake gesture is armed.
  await cursorPage.waitForTimeout(400);
  const cursorReady = await cursorPage.evaluate(() => {
    const pointer = document.querySelector('.cursor-mode-pointer');
    const path = pointer?.querySelector('.cursor-mode-pointer__arrow path');
    const aura = pointer?.querySelector('.cursor-mode-pointer__aura');
    return {
      ready: pointer?.getAttribute('data-ready'),
      fill: path ? getComputedStyle(path).fill : '',
      glow: aura ? Number.parseFloat(getComputedStyle(aura).opacity) : 0,
    };
  });
  check(
    '停留 0.3 秒后光标改用色卡颜色',
    cursorReady.ready === 'true' &&
      cursorReady.fill.includes('cursor-ready-fill') &&
      cursorReady.glow > 0.05,
    JSON.stringify(cursorReady),
  );
  for (const x of [760, 700, 760, 700, 760]) {
    await cursorPage.mouse.move(x, 380);
    await cursorPage.waitForTimeout(55);
  }
  await cursorPage.waitForTimeout(200);
  const shakeState = await cursorPage.evaluate(() => ({
    menu: Boolean(document.querySelector('.cursor-mode-menu')),
    positioned: document.querySelector('.cursor-mode-menu')?.classList.contains('is-positioned'),
  }));
  check('停留后晃动鼠标打开页内 AI 菜单', shakeState.menu && shakeState.positioned, JSON.stringify(shakeState));
  const layerState = await cursorPage.evaluate(() => {
    const pointer = document.querySelector('.cursor-mode-pointer');
    const menu = document.querySelector('.cursor-mode-menu');
    return {
      pointer: pointer ? Number.parseInt(getComputedStyle(pointer).zIndex, 10) : 0,
      menu: menu ? Number.parseInt(getComputedStyle(menu).zIndex, 10) : 0,
    };
  });
  check(
    'AI 光标位于菜单之上',
    layerState.pointer > layerState.menu,
    JSON.stringify(layerState),
  );
  await cursorPage.screenshot({ path: path.join(shots, '07-cursor-menu.png') });

  const highlightComposer = cursorPage.locator('.cursor-mode-menu__composer input');
  await highlightComposer.fill('高亮标题');
  await highlightComposer.press('Enter');
  await cursorPage.waitForTimeout(800);
  const highlightState = await cursorPage.evaluate(() => ({
    highlight: document.querySelector('.cursor-mode-highlight')?.classList.contains('is-visible'),
    label: (document.querySelector('.cursor-mode-highlight span')?.textContent || '')
      .replace(/\s+/g, '')
      .trim(),
    h1: (document.querySelector('h1')?.textContent || '').replace(/\s+/g, '').trim(),
    url: location.pathname,
  }));
  check(
    'AI 菜单高亮当前页标题',
    highlightState.highlight &&
      highlightState.label.length > 0 &&
      (highlightState.h1.startsWith(highlightState.label.slice(0, 4)) ||
        highlightState.label.startsWith(highlightState.h1.slice(0, 4))) &&
      highlightState.url === '/',
    JSON.stringify(highlightState),
  );

  await cursorPage.keyboard.press('Alt+Shift+K');
  await cursorPage.waitForTimeout(200);
  check(
    '键盘可以打开 AI 菜单',
    await cursorPage.locator('.cursor-mode-menu').isVisible(),
  );
  const quickCommands = await cursorPage.evaluate(() =>
    Array.from(
      document.querySelectorAll('[aria-label="AI 光标快捷入口"] button'),
      (button) => (button.textContent ?? '').trim(),
    ),
  );
  check('光标菜单提供跨功能快捷入口', quickCommands.includes('光标记忆'), quickCommands.join(','));

  await cursorPage.keyboard.press('Alt+Shift+P');
  await cursorPage.waitForTimeout(200);
  const commandPalette = cursorPage.locator('.cursor-command-palette');
  const paletteReady = await commandPalette.isVisible();
  if (paletteReady) await commandPalette.locator('input').fill('时间线');
  const paletteText = paletteReady ? await commandPalette.innerText() : '';
  check(
    '光标命令面板可以搜索命令',
    paletteReady && paletteText.includes('时间线') && !paletteText.includes('光标记忆'),
    paletteText.replace(/\s+/g, ' | ').slice(0, 120),
  );
  await cursorPage.keyboard.press('Escape');
  await cursorPage.waitForTimeout(150);
  check('Esc 可以关闭命令面板', (await cursorPage.locator('.cursor-command-palette').count()) === 0);
  await cursorPage.keyboard.press('Alt+Shift+K');
  await cursorPage.waitForTimeout(200);

  // No model in the test environment: the same input must still be understood
  // by the local fallback instead of ending at "没听懂".
  await cursorPage.route('**/api/cursor/plan', (route) =>
    route.fulfill({
      status: 412,
      contentType: 'application/json',
      body: JSON.stringify({ error: '尚未配置文本模型' }),
    }),
  );
  const cursorComposer = cursorPage.locator('.cursor-mode-menu__composer input');
  await cursorComposer.fill('打开文本创作，写一个城市夜晚的提纲');
  await cursorComposer.press('Enter');
  await cursorPage.waitForURL('**/studio/create?tab=text', { timeout: 10_000 });
  await cursorPage.waitForTimeout(700);
  const understood = await cursorPage.evaluate(() => ({
    url: location.pathname + location.search,
    prompt: (document.querySelector('[data-cursor-id="create.prompt"]'))?.value ?? '',
    cursor: document.documentElement.classList.contains('cursor-ai-mode'),
  }));
  check(
    '对话框输入能被理解并执行',
    understood.url.includes('/studio/create?tab=text') &&
      understood.prompt.includes('城市夜晚') &&
      understood.cursor,
    JSON.stringify(understood),
  );
  check('AI 菜单可以打开站内文本创作', cursorPage.url().includes('/studio/create?tab=text'));

  await cursorPage.keyboard.press('Escape');
  await cursorPage.waitForTimeout(250);
  const cursorRestored = await cursorPage.evaluate(() => ({
    mode: document.documentElement.classList.contains('cursor-ai-mode'),
    cursor: getComputedStyle(document.body).cursor,
  }));
  check(
    'Escape 恢复原生鼠标',
    !cursorRestored.mode && cursorRestored.cursor !== 'none',
    JSON.stringify(cursorRestored),
  );
  await cursorContext.close();

  const realErrors = errors.filter((line) => !/favicon|manifest|Download the React DevTools/i.test(line));
  check('运行过程无控制台错误', realErrors.length === 0, realErrors.slice(0, 3).join(' | '));
}

async function closeBrowser() {
  if (!browser) return;
  const current = browser;
  browser = null;
  await current.close().catch(() => undefined);
}

await ensureServer();
try {
  await run();
} catch (error) {
  record('执行中断', false, error instanceof Error ? error.message : String(error));
} finally {
  // A failed check must not leave the Playwright browser connected: Node then
  // sits in the event loop until the CI job's timeout (six hours by default).
  await closeBrowser();
  stopServer();
  await cleanupCloudTestUsers();
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
if (failed.length) {
  console.log('失败项：');
  for (const item of failed) console.log(` - ${item.name}${item.detail ? ` (${item.detail})` : ''}`);
  process.exitCode = 1;
}
