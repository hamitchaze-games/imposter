// בדיקת האיפוס בין ערב לערב: node test/reset.js
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const GAP = 360, HOUR = 3600e3;
const N = ['דנה', 'יוסי', 'נועה', 'איתי', 'רוני'];

(async () => {
  const browser = await chromium.launch();
  let page;
  const errors = [];
  const click = async (a, v) => { await page.click(`[data-a="${a}"]` + (v === undefined ? '' : `[data-v="${v}"]`)); await page.waitForTimeout(GAP); };
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify({ g: window.__game, p: window.__panto().P, G: window.__panto().G, modal: !document.getElementById('modal').hidden })));
  const ago = h => page.evaluate(ms => localStorage.setItem('hamitchaze.last', String(Date.now() - ms)), h * HOUR);

  // ערב שלם: שמות, הגדרות, משחק פנטו באמצע וסיבוב מתחזה באמצע
  async function evening() {
    if (page) await page.context().close();
    page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(URL);
    await click('pgame');
    for (const n of N) { await page.fill('#pname', n); await click('padd'); }
    await click('pcats'); await click('pbegin');
    await page.goto(URL);
    await click('go', 'setup');
    await click('add');
    for (let i = 0; i < 5; i++) await page.fill(`input[data-i="${i}"]`, N[i]);
    await page.click('[data-k="imp"][data-v="1"]');
    await click('sound');
    await click('go', 'cats'); await click('start');
    const s = await st();
    assert.equal(s.g.screen, 'reveal'); assert.ok(s.G, 'panto game saved');
    return s;
  }
  const sheet = () => page.innerText('#modal');
  const last = async (s, before, name) => {
    assert.ok(!s.g.resume && !s.g.round && !s.modal && s.G === null && s.g.screen === 'hub', 'old games dropped, no question on the picker: ' + name);
    assert.deepEqual([s.g.players, s.p.players], [N, N], 'names not deleted without asking: ' + name);
    assert.deepEqual([s.g.sound, s.g.cats, s.g.used], [false, before.g.cats, before.g.used], 'settings stay: ' + name);
  };
  const none = s => {
    assert.deepEqual([s.g.players, s.g.imposters, s.p.players, s.modal], [['', '', '', ''], 1, [], false], 'names cleared in both games');
    assert.equal(s.g.sound, false, 'settings stay');
  };

  // אותו ערב: כלום לא נמחק
  let before = await evening();
  assert.equal(await page.evaluate(() => localStorage.getItem('hamitchaze.ask')), '', 'first time: names typed now are never asked about');
  await ago(5.9);
  await page.goto(URL);
  let s = await st();
  assert.deepEqual(s.g.players, N); assert.ok(s.g.resume && s.modal, 'still asked about the round'); assert.ok(s.G);
  await click('resume');
  assert.equal((await st()).g.round.word, before.g.round.word, 'round goes on');

  await page.goto(URL); await click('discard');
  s = await st();
  assert.equal(s.g.screen, 'setup'); assert.ok(!s.modal, 'same evening: no question about the names');

  // מגרסה קודמת אין זמן: הסיבוב הפתוח נמשך, ועל השמות שואלים
  before = await evening();
  await page.evaluate(() => { localStorage.removeItem('hamitchaze.last'); localStorage.removeItem('hamitchaze.ask'); localStorage.setItem('hamitchaze.keep', '1'); });
  await page.goto(URL);
  s = await st();
  assert.equal(s.g.screen, 'reveal', 'update keeps the round'); assert.ok(s.G && !s.modal);
  await page.goto(URL); await click('discard');
  assert.ok((await sheet()).includes('אותם שחקנים'), 'asked after an update from an older version');

  // ערב אחר, אותם שחקנים
  before = await evening();
  await ago(6.1);
  await page.evaluate(() => localStorage.setItem('hamitchaze.keep', '1'));
  await page.goto(URL);
  await last(await st(), before, 'reopened');
  await page.dblclick('.game-card >> nth=0'); await page.waitForTimeout(GAP);
  for (const n of N) assert.ok((await sheet()).includes(n), 'the names are listed');
  await page.mouse.click(5, 5); await page.keyboard.press('Escape');
  assert.ok((await st()).modal, 'question waits for an answer');
  await page.goto(URL); await click('go', 'setup');
  assert.ok((await st()).modal, 'still asked after closing without answering');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'names-ask.png') });
  await click('samenames');
  s = await st(); assert.deepEqual([s.g.players, s.g.imposters, s.modal], [N, 2, false], 'same players');
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'names-setup.png') });
  await click('go', 'hub'); await click('go', 'setup'); assert.ok(!(await st()).modal, 'asked once');
  await click('go', 'hub'); await click('pgame'); assert.ok((await st()).modal, 'panto asks about its own list');
  await click('samenames'); assert.deepEqual((await st()).p.players, N);

  // ניקוי ידני, עם אישור
  await click('askclear'); await click('close'); assert.deepEqual((await st()).p.players, N, 'cancel keeps the names');
  await click('askclear'); await click('clearnames'); none(await st());
  assert.equal(await page.locator('[data-a="askclear"]').count(), 0);
  for (const n of N.slice(0, 4)) { await page.fill('#pname', n); await click('padd'); }
  await click('pcats'); await click('pbegin'); assert.equal((await st()).g.screen, 'p-next', 'panto playable after clearing');

  // האפליקציה נשארה פתוחה ברקע שבועיים, ובאים שחקנים חדשים
  before = await evening();
  await ago(24 * 14);
  await Promise.all([page.waitForNavigation(), page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); })]);
  await page.waitForFunction(() => window.__game && window.__game.screen === 'hub');
  await last(await st(), before, 'back from the background');
  await click('go', 'setup'); await click('newnames'); none(await st());
  await click('go', 'hub'); await click('pgame'); s = await st();
  assert.ok(s.g.screen === 'p-setup' && !s.modal, 'new players: panto does not ask again');
  await page.goto(URL); none(await st());

  // שעון שזז אחורה לא מוחק
  before = await evening();
  await ago(-48);
  await page.goto(URL);
  assert.deepEqual((await st()).g.players, N, 'clock moved back');

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('✅ בדיקות האיפוס עברו');
})().catch(e => { console.error('❌', e); process.exit(1); });
