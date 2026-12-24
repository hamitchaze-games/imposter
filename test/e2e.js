// בדיקת קצה-לקצה: node test/e2e.js
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SHOTS = process.env.SHOTS;
const GAP = 360; // ההגנה מלחיצה כפולה בשלב החשיפה

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  // אחרי כרטיס משחק או "להמשיך / להתחיל מחדש" מחכים קצת: לחיצה מיידית נבלעת בכוונה (הגנה מלחיצה כפולה)
  const click = async t => { await page.click(`[data-a="${t}"]`); if (['resume', 'discard'].includes(t)) await page.waitForTimeout(GAP); };
  const goto = async v => { await page.click(`[data-a="go"][data-v="${v}"]`); if (v === 'setup') await page.waitForTimeout(GAP); };
  const shot = async n => SHOTS && (await page.waitForTimeout(350), page.screenshot({ path: path.join(SHOTS, n + '.png') }));
  const game = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__game)));
  const text = () => page.textContent('#app');

  async function setup(names, imps) {
    await page.goto(URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL);
    await goto('setup');
    while (await page.locator('input[type=text]').count() < names.length) await click('add');
    while (await page.locator('input[type=text]').count() > names.length) await page.click('[data-a="rm"][data-v="0"]');
    for (let i = 0; i < names.length; i++) await page.fill(`input[data-i="${i}"]`, names[i]);
    for (let i = 1; i < imps; i++) await page.click('[data-k="imp"][data-v="1"]');
  }
  // כל שחקן בתורו מקבל את המכשיר, רואה את הכרטיס ומסתיר
  async function reveal(names, from = 0) {
    const seen = [];
    for (let i = from; i < names.length; i++) {
      assert.ok((await page.textContent('.pass-name')).includes(names[i]), 'device goes to ' + names[i]);
      assert.equal(await page.locator('.secret[data-role]').count(), 0, 'secret hidden before tap');
      await page.waitForTimeout(GAP);
      await click('show');
      const role = await page.getAttribute('.secret', 'data-role');
      seen.push({ role, word: role === 'civ' ? await page.textContent('#secret-word') : null, text: await page.textContent('.secret') });
      if (i === 0) await shot(role === 'imp' ? '3-imposter' : '3-word');
      await page.waitForTimeout(GAP);
      await click('next');
    }
    return seen;
  }
  async function revealImposter() { await click('askreveal'); await click('revealyes'); }

  // 1. ברירות מחדל + סיבוב מלא על מכשיר אחד
  const P = ['דנה', 'יוסי', 'נועה', 'איתי'];
  await page.goto(URL);
  await shot('1-home');
  await setup(P, 1);
  let g = await game();
  assert.equal(g.timerOn, false, 'timer off by default');
  assert.equal(g.hint, true, 'hint on by default');
  assert.equal(g.sound, true, 'sound on by default');
  assert.ok(!g.cats.includes('adult') && g.cats.includes('funny') && g.cats.length === 17, 'adult category is off until chosen');
  await click('sound');
  assert.equal((await game()).sound, false, 'sound can be switched off');
  await page.goto(URL);
  assert.equal((await game()).sound, false, 'sound choice is remembered');
  await goto('setup');
  await click('sound');
  assert.equal(await page.locator('[data-k="time"]').count(), 0, 'no minutes stepper while timer off');
  await shot('2-setup');
  await goto('cats');
  await shot('2b-cats');
  await click('start');
  let seen = await reveal(P);
  g = await game();
  assert.equal(seen.filter(s => s.role === 'imp').length, 1, 'exactly one imposter');
  assert.deepEqual([...new Set(seen.filter(s => s.role === 'civ').map(s => s.word))], [g.round.word], 'all others see the same word');
  const impCard = seen.find(s => s.role === 'imp').text;
  const myHint = Object.values(g.round.hints)[0];
  assert.ok(myHint && impCard.includes(myHint), 'imposter gets a hint word');
  assert.ok(await page.evaluate(([w, h]) => window.CATEGORIES.some(c => c.hintsAll[w] && c.hintsAll[w].includes(h)), [g.round.word, myHint]), 'hint belongs to the secret word');
  assert.ok(!impCard.includes('קטגוריה') && !impCard.includes(g.round.cat.name), 'hint does not name the category');
  assert.ok(!impCard.includes(g.round.word), 'imposter never sees the word');

  // אחרי האחרון: "התחל משחק", ורק אז מוצג מי פותח
  assert.equal(g.screen, 'ready');
  assert.equal(await page.locator('#starter').count(), 0, 'opener not shown before start');
  await shot('4-ready');
  await click('begin');
  await page.waitForSelector('#starter[data-done]'); // ההגרלה מסתיימת
  g = await game();
  assert.equal(g.screen, 'discuss');
  assert.equal(await page.textContent('#starter'), P[g.round.starter], 'opener is shown');
  assert.equal(await page.locator('#timer').count(), 0, 'no timer unless chosen');
  assert.equal(await page.locator('[data-a="vote"], [data-a="accuse"]').count(), 0, 'no suspect marking step');
  await shot('5-discuss');

  // חשיפה: אפשר להתחרט, ואז רואים מי המתחזה ומה המילה
  await click('askreveal');
  await click('close');
  assert.equal((await game()).screen, 'discuss', 'cancel keeps the round going');
  await revealImposter();
  g = await game();
  assert.equal(g.screen, 'result');
  assert.equal(await page.textContent('#imp-names'), P[g.round.imps[0]]);
  assert.equal(await page.textContent('#result-word'), g.round.word);
  await shot('6-reveal');

  const prev = g.round.word;
  // 2. סיבוב שני: מילה חדשה
  await click('start');
  await reveal(P);
  await click('begin');
  await revealImposter();
  g = await game();
  assert.notEqual(g.round.word, prev, 'no word repeat');
  // 3. סיבוב שלישי
  await click('start');
  await reveal(P);
  await click('begin');
  await revealImposter();
  await click('start');

  // 4. שמירה: רענון באמצע חלוקת הכרטיסים, במסך "התחל משחק" ובדיון
  await page.waitForTimeout(GAP);
  await page.dblclick('[data-a="show"]');
  g = await game();
  assert.equal(g.round.turn, 0, 'double tap does not skip a player');
  assert.equal(g.round.shown, true, 'double tap leaves the card open');
  await page.waitForTimeout(GAP);
  await page.dblclick('[data-a="next"]');
  g = await game();
  assert.equal(g.round.turn, 1);
  assert.equal(g.round.shown, false, 'double tap on hide does not reveal the next player');
  const mid = g.round;
  // חזרה לאפליקציה באמצע סיבוב: שואלים אם להמשיך או להתחיל מחדש
  const resumeBack = async () => { assert.ok(await page.isVisible('#modal [data-a="resume"]'), 'resume prompt shown'); await click('resume'); };
  await page.goto(URL);
  g = await game();
  assert.equal(g.screen, 'hub', 'app opens on the game picker before answering');
  assert.equal(await page.locator('.secret[data-role]').count(), 0, 'no secret card shown before answering');
  await page.keyboard.press('Escape');
  assert.ok(await page.isVisible('#modal [data-a="resume"]'), 'prompt cannot be dismissed without answering');
  await page.mouse.click(5, 5);
  assert.ok(await page.isVisible('#modal [data-a="resume"]'), 'tapping beside the prompt does not dismiss it');
  assert.ok(!(await page.innerText('#modal .sheet')).includes('מסך הבית'), 'prompt does not promise a home screen');
  await resumeBack();
  g = await game();
  assert.equal(g.screen, 'reveal', 'round restored after choosing to continue');
  assert.equal(g.round.word, mid.word);
  assert.deepEqual(g.round.imps, mid.imps);
  assert.equal(g.round.turn, 1, 'same player turn after reload');
  await reveal(P, 1);
  await page.goto(URL);
  await resumeBack();
  assert.equal((await game()).screen, 'ready', 'ready screen restored');
  await click('begin');
  await page.goto(URL);
  await resumeBack();
  g = await game();
  assert.equal(g.screen, 'discuss');
  assert.equal(await page.textContent('#starter'), P[g.round.starter], 'same opener after reload');
  await revealImposter();
  // סיבוב שנחשף הסתיים: אחרי עדכון גרסה התוצאה עדיין על המסך, ובחזרה רגילה לא שואלים עליו
  const finished = (await game()).round;
  await page.evaluate(() => sessionStorage.setItem('hamitchaze.keep', '1'));
  await page.reload();
  g = await game();
  assert.equal(g.screen, 'result', 'result restored after an update');
  assert.equal(await page.textContent('#result-word'), finished.word, 'same finished round after an update');
  await page.goto(URL);
  assert.ok(await page.isHidden('#modal'), 'no unfinished-round prompt after a finished round');
  g = await game();
  assert.equal(g.screen, 'hub', 'after a finished round the app opens on the picker');
  assert.deepEqual(g.players, P, 'players kept after a finished round');
  // התחלה מחדש: הסיבוב נמחק ומגיעים ישר למסך השחקנים, עם אותם שחקנים
  await goto('setup');
  await goto('cats');
  await click('start');
  await page.goto(URL);
  await click('discard');
  g = await game();
  assert.equal(g.screen, 'setup', 'starting over lands directly on the setup');
  assert.equal(g.round, null, 'discarded round is gone');
  assert.deepEqual(g.players, P, 'players kept after starting over');
  assert.ok(await page.isHidden('#modal'), 'nothing left open after starting over');
  await page.goto(URL);
  assert.ok(await page.isHidden('#modal'), 'no prompt after discarding');
  await goto('setup');
  await goto('hub');
  assert.equal((await game()).screen, 'hub', 'back arrow on the setup returns to the picker');

  // 4ב. הכניסה ישירה: כרטיס ← מסך ההגדרות, בלי מסך באמצע, ובלי שאלה על סיבוב שלא היה
  const cards = page.locator('.game-card');
  await page.goto(URL);
  assert.ok(await page.isHidden('#modal'), 'no prompt when no round was started');
  await cards.nth(0).click(); await page.waitForTimeout(GAP);
  assert.equal((await game()).screen, 'setup', 'imposter card opens the setup directly');
  assert.ok(await page.isVisible('input[data-i="0"]') && await page.isVisible('[data-a="go"][data-v="cats"]'), 'players setup is on screen');
  // איך משחקים: נפתח מההגדרות ונסגר חזרה אליהן, והשחקנים נשארים
  assert.equal(await page.getAttribute('[data-a="rules"]', 'aria-label'), 'איך משחקים');
  await click('rules');
  assert.ok((await page.innerText('#modal .sheet')).includes('המילה הסודית'), 'imposter rules open from the setup');
  await click('close');
  assert.ok(await page.isHidden('#modal'));
  assert.equal((await game()).screen, 'setup', 'closing the rules stays on the setup');
  assert.equal(await page.inputValue('input[data-i="0"]'), P[0], 'players still filled in');
  await page.click('.topbar [data-a="go"][data-v="hub"]');
  assert.equal((await game()).screen, 'hub', 'setup back arrow returns to the picker');
  // מה שהיה במסך שהוסר נמצא במסך בחירת המשחק
  assert.ok(await page.isVisible('[data-a="share"]'), 'share is on the picker');
  const version = require('fs').readFileSync(path.resolve(__dirname, '..', 'app.js'), 'utf8').match(/VERSION = '([\d.]+)'/)[1];
  assert.ok((await page.innerText('.ver')).includes(version), 'version is on the picker');
  await cards.nth(1).click(); await page.waitForTimeout(GAP);
  assert.equal((await game()).screen, 'p-setup', 'panto card opens its setup directly');
  await click('phub');
  // משחק שלם: מבחירת המשחק עד התוצאה וחזרה לבחירת המשחק
  await cards.nth(0).click(); await page.waitForTimeout(GAP);
  await goto('cats');
  await page.click('.topbar [data-a="go"]');
  assert.equal((await game()).screen, 'setup', 'categories back arrow returns to the setup');
  await goto('cats');
  await click('start');
  await reveal(P);
  await click('begin');
  await revealImposter();
  assert.equal((await game()).screen, 'result');
  await goto('setup');
  await goto('hub');
  assert.equal((await game()).screen, 'hub', 'full game ends back on the picker');
  await page.goto(URL);
  assert.ok(await page.isHidden('#modal'), 'no prompt after leaving a finished game');

  // 4ג. שמירות ישנות, גם כאלה שנשמרו על המסך שהוסר, נפתחות על בחירת המשחק בלי לאבד כלום
  const oldRound = { word: 'פיצה', hint: 'גבינה', hints: { 1: 'גבינה' }, cat: { id: 'food', name: 'אוכל' }, imps: [1], turn: 3, shown: false, starter: 2, timed: false, left: 0, paused: false };
  const P5 = P.concat('רוני');
  const old = extra => Object.assign({ players: P5, imposters: 2, hint: false, sound: false, timerOn: true, timerMin: 7, cats: ['food', 'jobs'], seenCats: ['food', 'animals', 'places', 'jobs', 'objects', 'sports', 'israel', 'holidays', 'home', 'transport', 'nature', 'school', 'feelings', 'tech', 'funny', 'types', 'nightlife', 'adult'], used: ['food:פיצה'], screen: null, round: null }, extra);
  const openOld = async d => {
    await page.evaluate(v => { localStorage.clear(); localStorage.setItem('hamitchaze.v1', JSON.stringify(v)); localStorage.setItem('hamitchaze.ver', '1.16'); localStorage.setItem('hamitchaze.last', String(Date.now())); }, d);
    await page.goto(URL);
  };
  const olds = [['1.16 on the removed screen', old({})], ['removed screen by name', old({ screen: 'home' })], ['removed screen with a leftover round', old({ screen: 'home', round: oldRound })],
    ['old scores', old({ screen: 'home', scores: { 'דנה': 3 } })], ['finished round', old({ screen: 'result', round: Object.assign({ revealed: true }, oldRound) })]];
  for (const [name, d] of olds) {
    await openOld(d);
    g = await game();
    assert.equal(g.screen, 'hub', 'opens on the picker: ' + name);
    assert.ok(await cards.nth(0).isVisible(), 'picker is drawn: ' + name);
    assert.equal(await page.locator('#modal [data-a="resume"]').count(), 0, 'no unfinished-round prompt: ' + name);
    assert.ok((await page.innerText('#modal .sheet')).includes('מה חדש'), 'news is shown on the picker: ' + name);
    await click('close');
    await cards.nth(0).click(); await page.waitForTimeout(GAP);
    g = await game();
    assert.equal(g.screen, 'setup', 'card opens the setup: ' + name);
    assert.deepEqual([g.players, g.imposters, g.hint, g.sound, g.timerOn, g.timerMin, g.cats, g.used], [P5, 2, false, false, true, 7, ['food', 'jobs'], ['food:פיצה']], 'players and settings kept: ' + name);
  }
  // לחיצה כפולה על הכרטיס או על "התחלה מחדש" לא לוחצת על מה שמופיע מתחת לאצבע (הוספה או מחיקה של שחקן, למשל)
  const ten = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז', 'ח', 'ט', 'י'];
  for (const list of [ten.slice(0, 8), ten]) {
    await openOld(old({ players: list }));
    await click('close');
    const box = await cards.nth(0).boundingBox();
    const x = box.x + 32, y = box.y + box.height / 2;
    await page.mouse.dblclick(x, y);
    g = await game();
    assert.equal(g.screen, 'setup');
    const under = await page.evaluate(([a, b]) => { const e = document.elementFromPoint(a, b).closest('button'); return e && e.dataset.a; }, [x, y]);
    assert.ok(['add', 'rm'].includes(under), 'the check really hits a player button: ' + under);
    assert.deepEqual(g.players, list, 'double tap on the card does not add or remove a player');
  }
  await openOld(old({ players: P.slice(0, 3), timerOn: false, screen: 'ready', round: Object.assign({}, oldRound, { turn: 2 }) }));
  await page.dblclick('[data-a="discard"]');
  assert.equal((await game()).screen, 'setup', 'double tap on start-over stays on the setup');
  // עדכון שנלחץ על המסך שהוסר: נפתח על בחירת המשחק
  for (const d of [old({}), old({ screen: 'home', round: oldRound })]) {
    await page.evaluate(() => sessionStorage.setItem('hamitchaze.keep', '1'));
    await openOld(d);
    assert.equal((await game()).screen, 'hub', 'update from the removed screen opens on the picker');
    assert.equal(await cards.count(), 2, 'picker is drawn after an update from the removed screen');
  }
  // סיבוב שבאמת באמצע, מגרסה קודמת: שואלים, ואפשר להמשיך אותו
  for (const screen of ['reveal', 'ready', 'discuss']) {
    await openOld(old({ screen, round: oldRound }));
    await resumeBack();
    g = await game();
    assert.equal(g.screen, screen, 'old unfinished round continues: ' + screen);
    assert.equal(g.round.word, 'פיצה');
  }

  // 5. 7 שחקנים, 3 מתחזים, בלי רמז, עם הגבלת זמן
  const P7 = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ז'];
  await setup(P7, 3);
  assert.ok(await page.isDisabled('[data-k="imp"][data-v="1"]'), 'max imposters for 7 is 3');
  await click('hint');
  await click('timer');
  assert.equal(await page.locator('[data-k="time"]').count(), 2, 'minutes stepper appears with timer');
  await goto('cats');
  await click('start');
  seen = await reveal(P7);
  const imps7 = seen.filter(s => s.role === 'imp');
  assert.equal(imps7.length, 3);
  assert.ok(imps7.every(s => s.text.includes('אין רמז') && !s.text.includes('קטגוריה')), 'no hint when switched off');
  assert.ok(imps7.every(s => s.text.includes('עוד 2 מתחזים')), 'imposters told how many others');
  await click('begin');
  const t0 = (await game()).round.left;
  assert.equal(t0, 180);
  await page.waitForTimeout(2200);
  const t1 = (await game()).round.left;
  assert.ok(t0 - t1 >= 1 && t0 - t1 <= 3, 'timer ticks');
  await click('pause');
  await page.waitForTimeout(1400);
  assert.equal((await game()).round.left, t1, 'timer pauses');
  await page.goto(URL);
  await click('resume');
  assert.equal((await game()).round.paused, true, 'timer comes back paused after reload');
  await click('pause');
  await page.evaluate(() => { window.__game.round.left = 1; });
  await page.waitForTimeout(1600);
  assert.ok((await text()).includes('נגמר הזמן'), 'time-up message');
  await shot('5b-timer');
  await revealImposter();
  g = await game();
  assert.ok((await page.textContent('.result-banner')).includes('המתחזים היו'), 'plural wording');
  const names7 = await page.textContent('#imp-names');
  g.round.imps.forEach(i => assert.ok(names7.includes(P7[i])));

  // 6. קלט בעייתי: שמות כפולים, מינימום שחקנים, בלי קטגוריות, שם עם HTML
  await setup(['<b>x</b>', 'רון', 'רון'], 1);
  assert.equal(await page.locator('[data-a="rm"]:not([disabled])').count(), 0, 'cannot go below 3');
  await goto('cats');
  await click('start');
  g = await game();
  assert.equal(g.screen, 'setup');
  assert.ok(g.error.includes('אותו שם'));
  await page.fill('input[data-i="2"]', 'גל');
  await goto('cats');
  assert.equal(await page.textContent('[data-a="allcats"]'), 'נקו הכול', 'select-all button is gender-neutral');
  await click('allcats');
  assert.equal(await page.textContent('[data-a="allcats"]'), 'בחרו הכול');
  assert.ok(await page.isDisabled('[data-a="start"]'), 'no categories = cannot start');
  await click('allcats');
  assert.ok(!(await game()).cats.includes('adult'), 'select-all leaves the adult category off');
  await page.click('[data-a="cat"][data-v="adult"]');
  assert.ok((await game()).cats.includes('adult'), 'adult category can be switched on');
  await click('allcats');
  await page.click('[data-a="cat"][data-v="adult"]');
  assert.deepEqual((await game()).cats, [], 'everything off again');
  // מי ששיחק בגרסה קודמת מקבל את הקטגוריות החדשות דלוקות, בלי קטגוריית המבוגרים
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('hamitchaze.v1')); d.cats = ['food', 'animals']; delete d.seenCats; d.screen = null; d.round = null; localStorage.setItem('hamitchaze.v1', JSON.stringify(d)); });
  await page.goto(URL);
  g = await game();
  assert.deepEqual(g.cats, ['food', 'animals', 'funny', 'types', 'nightlife'], 'new categories switch on for returning players');
  await goto('setup');
  await goto('cats');
  await click('allcats');
  await click('allcats');
  await page.click('[data-a="cat"][data-v="food"]');
  await click('start');
  g = await game();
  assert.equal(g.round.cat.id, 'food', 'word from chosen category');
  assert.equal(await page.locator('.pass-name b').count(), 0, 'names are escaped');

  // 7. הוגנות: המתחזה והפותח מוגרלים בסיכוי שווה; מילים לא חוזרות עד שהמאגר נגמר
  const stats = await page.evaluate(() => {
    const G = window.__game, app = document.getElementById('app');
    const press = a => { app.innerHTML = `<button data-a="${a}"></button>`; app.firstChild.click(); };
    const n = window.CATEGORIES.find(c => c.id === 'food').words.length;
    const words = [G.round.word];
    for (let i = 1; i < n; i++) { press('start'); words.push(G.round.word); }
    G.players = ['a', 'b', 'c', 'd', 'e']; G.imposters = 1;
    const imp = [0, 0, 0, 0, 0], first = [0, 0, 0, 0, 0];
    let same = 0;
    for (let i = 0; i < 3000; i++) {
      press('start'); imp[G.round.imps[0]]++;
      press('begin'); first[G.round.starter]++;
      if (G.round.starter === G.round.imps[0]) same++;
    }
    return { n, uniq: new Set(words).size, imp, first, same };
  });
  assert.equal(stats.uniq, stats.n, 'no repeats until pool exhausted');
  stats.imp.forEach(c => assert.ok(c > 510 && c < 690, 'fair imposter draw: ' + stats.imp));
  stats.first.forEach(c => assert.ok(c > 510 && c < 690, 'fair opener draw: ' + stats.first));
  assert.ok(stats.same > 510 && stats.same < 690, 'opener is independent of the imposter: ' + stats.same);

  // 8. חוקים + שלמות מאגר המילים
  await page.evaluate(() => localStorage.clear());
  await page.goto(URL);
  await goto('setup');
  await click('rules');
  assert.ok(await page.isVisible('.sheet'));
  await shot('9-rules');
  await click('close');
  assert.ok(await page.isHidden('#modal'));
  const data = await page.evaluate(() => window.CATEGORIES.map(c => ({ id: c.id, n: c.words.length, dup: c.words.length - new Set(c.words).size })));
  data.forEach(c => { assert.ok(c.n >= 50, c.id + ' has >=50 words'); assert.equal(c.dup, 0, c.id + ' has duplicates'); });
  const longWords = await page.evaluate(() => window.CATEGORIES.flatMap(c => c.words.filter(w => w.trim().split(/\s+/).length > 2)));
  assert.deepEqual(longWords, [], 'every game word is at most two words');
  const cross = await page.evaluate(() => { const all = window.CATEGORIES.flatMap(c => c.words); return all.filter((w, i) => all.indexOf(w) !== i); });
  assert.deepEqual(cross, [], 'no word appears in two categories');
  const badHints = await page.evaluate(() => window.CATEGORIES.flatMap(c => c.words.filter(w => {
    const h = c.hints[w];
    return !h || h.includes('|') || h === w || w.includes(h) || h.includes(w) || c.words.includes(h) || h === c.name;
  })));
  assert.deepEqual(badHints, [], 'every word has a hint that does not give the word or category away');
  const fewHints = await page.evaluate(() => window.CATEGORIES.flatMap(c => c.words.filter(w => new Set(c.hintsAll[w]).size < 4)));
  assert.deepEqual(fewHints, [], 'every word has at least 4 different hints');
  const badAll = await page.evaluate(() => window.CATEGORIES.flatMap(c => c.words.filter(w => c.hintsAll[w].some(h => h === w || w.includes(h) || h.includes(w) || c.words.includes(h) || h === c.name))));
  assert.deepEqual(badAll, [], 'no extra hint gives the word or category away');
  // כמה מתחזים: כל אחד מקבל רמז אחר
  await setup(P7, 3);
  await goto('cats');
  await click('start');
  seen = await reveal(P7);
  const impHints = await page.evaluate(() => window.__game.round.hints);
  const given = Object.values(impHints);
  assert.equal(given.length, 3, 'three imposters got hints');
  assert.equal(new Set(given).size, 3, 'each imposter gets a different hint');
  seen.filter(s => s.role === 'imp').forEach(s => assert.ok(given.some(h => s.text.includes(h)), 'imposter card shows a hint'));

  // 9. התקנה כאפליקציה: מניפסט תקין, אייקונים קיימים, והמשחק עובד בלי רשת
  const fs = require('fs'), http = require('http'), root = path.resolve(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.webmanifest'), 'utf8'));
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.dir, 'rtl');
  manifest.icons.forEach(i => assert.ok(fs.statSync(path.join(root, i.src)).size > 1000, 'icon exists: ' + i.src));
  assert.ok(manifest.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const assets = [...sw.matchAll(/'([\w./-]+\.(?:html|css|js|png|woff2|webmanifest))'/g)].map(m => m[1]);
  assert.ok(assets.length >= 20, 'service worker lists the game files');
  assets.forEach(a => assert.ok(fs.existsSync(path.join(root, a)), 'cached file exists: ' + a));
  fs.readdirSync(path.join(root, 'fonts')).filter(f => f.endsWith('.woff2')).forEach(f => assert.ok(assets.includes('fonts/' + f), 'font cached: ' + f));
  const types = { html: 'text/html', css: 'text/css', js: 'text/javascript', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
  let bumped = false;
  const server = http.createServer((req, res) => {
    const f = path.join(root, decodeURIComponent(req.url.split('?')[0].replace(/\/$/, '/index.html')));
    if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    if (bumped && f.endsWith('sw.js')) { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(fs.readFileSync(f, 'utf8').replace(/hamitchaze-v\d+/, 'hamitchaze-next')); }
    res.writeHead(200, { 'Content-Type': types[f.split('.').pop()] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const web = 'http://127.0.0.1:' + server.address().port + '/';
  const p2 = await ctx.newPage();
  p2.on('pageerror', e => errors.push('web: ' + e.message));
  await p2.goto(web);
  await p2.evaluate(() => navigator.serviceWorker.ready);
  await p2.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(await p2.evaluate(async () => (await caches.keys()).length), 1, 'files cached for offline');
  assert.equal(await p2.locator('#update').count(), 0, 'no update notice on first install');
  // מה חדש: לא בהתקנה ראשונה, כן אחרי עדכון, ורק פעם אחת
  assert.ok(await p2.isHidden('#modal'), 'no news on a first visit');
  await p2.evaluate(() => { localStorage.setItem('hamitchaze.ver', '1.0'); });
  await p2.reload();
  assert.ok((await p2.innerText('#modal .sheet')).includes('מה חדש'), 'news shown after an update');
  if (process.env.SHOTS) await p2.screenshot({ path: path.join(process.env.SHOTS, 'news.png') });
  await p2.click('[data-a="close"]');
  await p2.reload();
  assert.ok(await p2.isHidden('#modal'), 'news shown only once');
  // מי שמתעדכן מגרסה שעוד לא זכרה מספר גרסה
  await p2.click('[data-a="go"][data-v="setup"]');
  await p2.waitForTimeout(GAP);
  await p2.click('[data-a="hint"]');
  await p2.click('[data-a="hint"]');
  assert.ok(await p2.evaluate(() => !!localStorage.getItem('hamitchaze.v1')), 'settings saved');
  await p2.evaluate(() => { localStorage.removeItem('hamitchaze.ver'); });
  await p2.reload();
  assert.ok(await p2.isVisible('#modal .sheet'), 'news shown to players coming from an older version');
  await p2.click('[data-a="close"]');
  // שיתוף לחברים: חלון השיתוף של המכשיר כשיש, ואחרת חלון עם וואטסאפ והעתקת קישור
  await p2.goto(web);
  await p2.evaluate(() => { window.__shared = null; Object.defineProperty(navigator, 'share', { configurable: true, value: d => { window.__shared = d; return Promise.resolve(); } }); });
  await p2.click('[data-a="share"]');
  const shared = await p2.evaluate(() => window.__shared);
  assert.ok(shared && shared.text.includes('https://hamitchaze-games.github.io/imposter/') && shared.text.includes('המתחזה'), 'native share gets the message and the link');
  assert.ok(await p2.isHidden('#modal'), 'no extra sheet when the device shares');
  await p2.evaluate(() => { Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }); });
  await p2.click('[data-a="share"]');
  const wa = await p2.getAttribute('#modal a.btn', 'href');
  assert.ok(wa.startsWith('https://wa.me/?text=') && decodeURIComponent(wa).includes('https://hamitchaze-games.github.io/imposter/'), 'whatsapp link carries the game link');
  assert.equal(await p2.inputValue('#modal .linkbox'), 'https://hamitchaze-games.github.io/imposter/');
  await p2.click('[data-a="copylink"]');
  await p2.waitForFunction(() => document.querySelector('[data-a="copylink"]').textContent !== 'העתקת הקישור');
  if (process.env.SHOTS) await p2.screenshot({ path: path.join(process.env.SHOTS, 'share.png') });
  await p2.click('#modal [data-a="close"]');
  assert.ok(await p2.isHidden('#modal'));
  // התקנה למסך הבית: כפתור במסך הבית, הסבר לפי סוג המכשיר, ונעלם כשהמשחק כבר מותקן
  assert.equal(await page.locator('[data-a="install"]').count(), 0, 'no install button when opened as a file');
  assert.equal(await p2.evaluate(() => window.__game.screen), 'hub', 'install, share and news live on the picker');
  await p2.click('[data-a="install"]');
  assert.ok((await p2.innerText('.sheet')).includes('שלוש הנקודות'), 'android install steps');
  await p2.click('[data-a="close"]');
  const iosCtx = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' });
  const ip = await iosCtx.newPage();
  ip.on('pageerror', e => errors.push('ios: ' + e.message));
  await ip.goto(web);
  assert.equal(await ip.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'home fits a small iPhone with the install button');
  await ip.click('[data-a="install"]');
  const iosText = await ip.innerText('.sheet');
  assert.ok(iosText.includes('השיתוף') && iosText.includes('הוסף למסך הבית'), 'iphone install steps');
  if (process.env.SHOTS) await ip.screenshot({ path: path.join(process.env.SHOTS, 'install-ios.png') });
  await ip.click('[data-a="close"]');
  if (process.env.SHOTS) await ip.screenshot({ path: path.join(process.env.SHOTS, 'install-home.png') });
  await ip.click('[data-a="install"]');
  await ip.click('[data-a="installed"]');
  assert.equal(await ip.locator('[data-a="install"]').count(), 0, 'install offer gone after "already installed"');
  await ip.reload();
  assert.equal(await ip.locator('[data-a="install"]').count(), 0, 'and it stays gone');
  if (process.env.SHOTS) await ip.screenshot({ path: path.join(process.env.SHOTS, 'install-gone.png') });
  await ip.evaluate(() => localStorage.removeItem('hamitchaze.installed'));
  await ip.reload();
  assert.equal(await ip.locator('[data-a="install"]').count(), 1);
  await ip.addInitScript(() => { Object.defineProperty(navigator, 'standalone', { get: () => true }); });
  await ip.reload();
  assert.equal(await ip.locator('[data-a="install"]').count(), 0, 'no install button inside the installed app');
  await iosCtx.close();
  // מדמים גרסה חדשה באתר: המכשיר מוריד אותה ומציע לעדכן
  await p2.reload();
  await p2.click('[data-a="go"][data-v="setup"]');
  await p2.waitForTimeout(GAP);
  await p2.click('[data-a="go"][data-v="cats"]');
  await p2.click('[data-a="start"]');
  const wordBefore = await p2.evaluate(() => window.__game.round.word);
  bumped = true;
  await p2.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
  await p2.waitForSelector('#update');
  assert.ok((await p2.innerText('#update')).includes('גרסה חדשה'), 'update notice shown');
  await Promise.all([p2.waitForNavigation(), p2.click('#update button')]);
  assert.equal(await p2.evaluate(() => window.__game.screen), 'reveal', 'update keeps the round going');
  assert.equal(await p2.evaluate(() => window.__game.round.word), wordBefore, 'same secret word after updating');
  assert.deepEqual(await p2.evaluate(() => caches.keys()), ['hamitchaze-next'], 'old version cleared after update');
  assert.equal(await p2.locator('#update').count(), 0, 'notice gone after updating');
  server.close(); server.closeAllConnections && server.closeAllConnections();
  await ctx.setOffline(true);
  await p2.reload();
  await p2.click('[data-a="resume"]');
  await p2.waitForTimeout(GAP);
  await p2.click('[data-a="show"]');
  assert.ok(await p2.evaluate(() => window.__game.round.shown), 'card opens offline');
  assert.equal(await p2.evaluate(() => window.__game.screen), 'reveal', 'game runs offline');
  assert.equal(await p2.evaluate(() => document.fonts.check('700 40px Karantina')), true, 'fonts load offline');
  await ctx.setOffline(false);
  await p2.close();

  assert.deepEqual(errors, [], 'no console errors');
  await browser.close();
  console.log('✅ כל הבדיקות עברו (' + data.reduce((s, c) => s + c.n, 0) + ' מילים ב-' + data.length + ' קטגוריות)');
})().catch(e => { console.error('❌', e); process.exit(1); });
