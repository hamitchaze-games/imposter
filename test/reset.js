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
  function cleared(s, before, name) {
    assert.deepEqual(s.g.players, ['', '', '', ''], 'imposter names cleared: ' + name);
    assert.equal(s.g.imposters, 1, name);
    assert.equal(s.g.screen, 'hub', name);
    assert.ok(!s.g.resume && !s.g.round && !s.modal, 'no question about an old round: ' + name);
    assert.deepEqual(s.p.players, [], 'panto names cleared: ' + name);
    assert.equal(s.G, null, 'old panto game cleared: ' + name);
    assert.equal(s.g.sound, false, 'settings stay: ' + name);
    assert.deepEqual(s.g.cats, before.g.cats, name);
    assert.deepEqual(s.g.used, before.g.used, 'used words stay: ' + name);
    assert.ok(s.g.used.length, 'a word was used');
  }

  // אותו ערב: כלום לא נמחק
  let before = await evening();
  await ago(5.9);
  await page.goto(URL);
  let s = await st();
  assert.deepEqual(s.g.players, N); assert.ok(s.g.resume && s.modal, 'still asked about the round'); assert.ok(s.G);
  await click('resume');
  assert.equal((await st()).g.round.word, before.g.round.word, 'round goes on');

  // גרסה קודמת לא שמרה זמן: העדכון עצמו לא מוחק, והספירה מתחילה ממנו
  await page.evaluate(() => { localStorage.removeItem('hamitchaze.last'); localStorage.setItem('hamitchaze.keep', '1'); });
  await page.goto(URL);
  s = await st();
  assert.deepEqual(s.g.players, N); assert.equal(s.g.screen, 'reveal', 'update in the middle of a round keeps it');
  assert.ok(await page.evaluate(() => +localStorage.getItem('hamitchaze.last') > 0), 'counting starts');

  // ערב אחר, גם אם נשאר סימון ישן של עדכון
  await ago(6.1);
  await page.evaluate(() => localStorage.setItem('hamitchaze.keep', '1'));
  await page.goto(URL);
  cleared(await st(), before, 'reopened');
  await page.goto(URL);
  assert.deepEqual((await st()).g.players, ['', '', '', '']);
  // ואפשר לשחק מיד בשני המשחקים
  await click('pgame');
  assert.equal((await st()).g.screen, 'p-setup', 'panto opens straight on its setup');
  for (const n of N.slice(0, 4)) { await page.fill('#pname', n); await click('padd'); }
  await click('pcats'); await click('pbegin');
  assert.equal((await st()).g.screen, 'p-next');

  // האפליקציה נשארה פתוחה ברקע שבועיים
  before = await evening();
  await ago(24 * 14);
  await Promise.all([page.waitForNavigation(), page.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); })]);
  await page.waitForFunction(() => window.__game && window.__game.screen === 'hub');
  cleared(await st(), before, 'came back from the background');

  // שעון שזז אחורה לא מוחק
  before = await evening();
  await ago(-48);
  await page.goto(URL);
  assert.deepEqual((await st()).g.players, N, 'clock moved back');

  assert.deepEqual(errors, []);
  await browser.close();
  console.log('✅ בדיקות האיפוס עברו');
})().catch(e => { console.error('❌', e); process.exit(1); });
