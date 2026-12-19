// Local browser regression. All network access and backend operations are simulated.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(3500);
    const errors = [];
    p.on('pageerror', (e) => {
      errors.push(e);
      console.error(e);
    });
    await p.route(/^https?:/, (r) => r.abort());
    await p.route('**/app-config.js', (r) =>
      r.fulfill({
        contentType: 'application/javascript',
        body: "window.RIGHT_MARK_CONFIG={url:'https://example.invalid',anonKey:'test'}",
      }),
    );
    await p.addInitScript(() => {
      const user = { id: 'student', email: 'test@example.invalid' };
      const exam = { id: 'test', title: 'Light and reflection', subject: ' Science ', duration_minutes: 30 };
      const banks = [exam,
        {id:'social',title:'Reform movements',subject:'Social Science – History'},
        {id:'history',title:'Ancient History',subject:'History'},
        {id:'english',title:'Idioms',subject:'General english'},
        {id:'legacy',title:'Science mock',subject:null},
        {id:'d66f3cf4-7fda-4d5d-91ce-42a0121cf3ec',title:'Polity',subject:null}
      ];
      const questions = Array.from({ length: 12 }, (_, i) => ({
        id: 'q' + i,
        question_text: 'Which of these materials is transparent?',
        option_a: 'Wood',
        option_b: 'Clear glass',
        option_c: 'Steel',
        option_d: 'Cardboard',
        marks: 1,
      }));
      window.checks = 0;
      window.submissions = [];
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: { user } } }),
            getUser: async () => ({ data: { user } }),
            onAuthStateChange() {},
          },
          rpc: async (name, args) => {
            if (name === 'check_practice_answer') {
              window.checks++;
              return {
                data: {
                  is_correct: args.p_selected_option === 1,
                  correct_option: 1,
                  explanation: 'Light passes through clear glass.',
                },
              };
            }
            if (name === 'submit_exam') {
              submissions.push(args);
              if (window.failSave) return { error: { message: 'Request failed' } };
              return {
                data: {
                  score: 1,
                  total_marks: 12,
                  percentage: 8.33,
                  review: questions.map((q, i) => ({
                    question_id: q.id,
                    correct_option: 1,
                    is_correct: i === 0,
                  })),
                },
              };
            }
            return { data: 1 };
          },
          from(table) {
            let one = false;
            let data = { exams: [exam], questions, profiles: [{ role: 'student', full_name: 'Maya Rao' }], attempts: window.historyRows || [] }[table] || [];
            return {
              select(fields) {
                if (table==='exams' && fields.includes('subject')) data=banks;
                return this;
              },
              eq() {
                return this;
              },
              order() {
                return this;
              },
              single() {
                one = true;
                return this;
              },
              maybeSingle() {
                return this.single();
              },
              then(cb) {
                cb({ data: one ? data[0] : data });
              },
            };
          },
        }),
      };
    });
    await p.goto('file://' + process.cwd() + '/index.html');
    const button = (name) => p.getByRole('button', { name, exact: true });
    const select = (i) => p.locator('.mcqChoice:visible').nth(i).click();
    async function jump(n) {
      const map = p.locator('.questionMap:visible');
      if (!(await map.evaluate((el) => el.open))) await map.locator('summary').click();
      await map
        .locator('.questionNumber')
        .nth(n - 1)
        .click();
    }
    async function widths() {
      for (const width of [320, 390, 768, 1024, 1366]) {
        await p.setViewportSize({ width, height: 810 });
        assert(
          await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
          'overflow at ' + width,
        );
      }
    }
    await widths();
    assert.deepEqual(
      await p.evaluate(() => [0, 20, 21, 41, 61, 76, 90, 99.99, 100].map((value) =>
        scoreReaction(value, document.createElement('p')).querySelector('img').dataset.mood,
      )),
      ['sad', 'sad', 'thinking', 'hopeful', 'happy', 'excited', 'amazed', 'amazed', 'perfect'],
    );
    await p.click('#greetMarky');
    assert.match(await p.innerText('#markyGreeting'), /Marky/);
    await p.keyboard.press('Enter');
    await p.keyboard.press('Enter');
    assert.match(await p.innerText('#markyGreeting'), /dizzy/);
    assert.match(await p.textContent('#dashMessage'), /Welcome, Maya!/);
    await p.evaluate(() => loadOnlineResults());
    assert.equal(await p.locator('#resultsMessage .markyWaiting').count(), 1);
    await p.click('#school [data-subject="English"]');
    await p.waitForSelector('#practiceMessage .markyWaiting');
    assert.match(await p.innerText('#practiceMessage'), /No published question banks for English/);
    assert.equal(await p.locator('.bankChoice').count(),0);
    await button('All subjects').click();
    await p.locator('.bankChoice').filter({hasText:'Indian Polity'}).click();
    assert.deepEqual(await p.locator('.bankChoice strong').allTextContents(),['Polity']);
    await p.click('.desktop [data-page=home]');
    await p.click('#school [data-subject="Social Science"]');
    await p.waitForSelector('.bankChoice');
    assert.deepEqual(await p.locator('.bankChoice strong').allTextContents(),['Reform movements']);
    await widths();
    await p.click('.desktop [data-page=home]');
    await p.click('#school [data-subject="Science"]');
    await p.waitForSelector('.bankChoice');
    assert.deepEqual(await p.locator('.bankChoice strong').allTextContents(),['Light and reflection']);
    await p.click('.bankChoice');
    await p.waitForSelector('.mcqCard');
    await select(0);
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.locator('input:checked').first().inputValue(), '1');
    await button('Check answer').click();
    await p.waitForSelector('#practiceFeedback.isSuccess');
    assert(await p.isVisible('#practiceFeedback [data-mood=excited]'));
    await widths();
    await button('Change chapter').click();
    await p.click('.bankChoice');
    assert(await p.isVisible('#practiceFeedback.isSuccess'));
    await button('Next').click();
    await select(0);
    await button('Previous').click();
    assert(await p.isVisible('#practiceFeedback.isSuccess'));
    assert(await p.locator('.mcqChoice input').first().isDisabled());
    assert.equal(await p.evaluate(() => checks), 1);
    await jump(2);
    assert.equal(await p.locator('input:checked').first().inputValue(), '0');
    await button('Check answer').click();
    await p.waitForSelector('#practiceFeedback.isError');
    assert(await p.isVisible('#practiceFeedback [data-mood=thinking]'));
    await p.setViewportSize({ width: 375, height: 812 });
    await jump(12);
    await button('Next unchecked').click();
    assert.match(await p.innerText('.mcqCard .mcqMeta'), /Question 3 of/);
    for (let index = 2; index < 12; index++) {
      await select(1);
      await button('Check answer').click();
      await p.waitForSelector('#practiceFeedback.isSuccess');
      const streak = index - 1;
      if (streak < 3) assert.equal(await p.locator('.streak').count(), 0);
      else assert.match(await p.innerText('.streak'), new RegExp(streak + ' in a row'));
      if (streak === 3) assert(await p.isVisible('#practiceFeedback .glowing'));
      if (streak === 5) assert(await p.isVisible('#practiceFeedback [data-mood=cool]'));
      if (streak === 10) assert(await p.isVisible('#practiceFeedback .onFire'));
      if (index < 11) await button('Next').click();
    }
    await button('See summary').click();
    assert.match(await p.innerText('#practiceQuestionHost'), /11 of 12 correct/);
    assert(await p.isVisible('#practiceQuestionHost [data-mood=amazed]'));
    await button('Review questions').click();
    assert(await p.isVisible('#practiceFeedback.isSuccess'));
    await p.evaluate(() => showPage('tests'));
    await button('Start examination').click();
    await p.waitForSelector('#liveQuestion');
    await select(1);
    await button('Flag for review').click();
    await button('Next question').click();
    await select(3);
    await button('Clear answer').click();
    await jump(10);
    await button('Previous').click();
    assert.match(await p.innerText('#liveQuestion .mcqMeta'), /Question 9 of/);
    await jump(1);
    assert.equal(await p.locator('#liveQuestion input:checked').inputValue(), '1');
    assert(!/Correct answer|Light passes/.test(await p.innerText('#examRunner')));
    await widths();
    await button('Submit exam').click();
    await button('Go to unanswered (11)').click();
    assert.match(await p.innerText('#liveQuestion .mcqMeta'), /Question 2 of/);
    await button('Submit exam').click();
    await button('Go to flagged (1)').click();
    await p.evaluate(() => {
      showPage('home');
      showPage('tests');
    });
    assert.equal(await p.locator('#liveQuestion input:checked').inputValue(), '1');
    await button('Submit exam').click();
    await p.evaluate(() => {
      window.historyRows = [{ exam_id: 'test', percentage: 8.33, created_at: '2026-01-01' }];
    });
    await button('Submit now').click();
    await p.waitForSelector('.reviewFeedback');
    assert.equal(await p.evaluate(() => submissions[0].p_answers[1].selected_option), null);
    assert(await p.isVisible('#examRunner [data-mood=sad]'));
    assert.match(await p.innerText('#examRunner .progressNote'), /First attempt/);
    await widths();
    await p.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await p.locator('#examRunner .markyPortrait').evaluate(
      (el) => getComputedStyle(el).animationName,
    ), 'none');
    await button('Skipped (11)').click();
    assert.equal(await p.locator('#examRunner .examQuestion:visible').count(), 11);
    await button('Correct (1)').click();
    assert.equal(await p.locator('#examRunner .examQuestion:visible').count(), 1);
    await button('Back to examinations').click();
    await button('Start examination').click();
    await button('Submit exam').click();
    await p.evaluate(() => {
      window.failSave = true;
      onlineDeadline = Date.now() - 100;
      refreshOnlineTimer();
    });
    await p.waitForSelector('#examAlert.isError');
    assert.equal(await p.locator('#examRunner .markyPortrait').count(), 0);
    assert(!(await p.isVisible('.submitDialog')));
    assert(await p.locator('#liveQuestion').evaluate((el) => el.inert));
    await p.evaluate(() => refreshOnlineTimer());
    assert.equal(await p.evaluate(() => submissions.length), 2);
    await p.evaluate(() => {
      window.failSave = false;
      window.historyRows.unshift({ exam_id: 'test', percentage: 0, created_at: '2025-12-31' });
    });
    await button('Retry submission').click();
    await p.waitForSelector('.reviewFeedback');
    assert(await p.isVisible('#examRunner .personalBest [data-mood=perfect]'));
    assert.match(await p.innerText('#examRunner .progressNote'), /Up 8.33 percentage points/);
    await widths();
    assert.deepEqual(errors, []);
    console.log('Student flows passed');
  } finally {
    await browser.close();
  }
})();
