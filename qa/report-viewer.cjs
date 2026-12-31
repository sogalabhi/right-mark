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
    await p.route(/^https:/, (r) => r.abort());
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
    await p.goto('http://127.0.0.1:8770/index.html');
    const button = (name) => p.getByRole('button', { name, exact: true });
    await p.evaluate(() => showPage('tests'));
    await button('Start examination').click();
    await p.waitForSelector('#liveQuestion');
    await p.locator('.mcqChoice:visible').nth(1).click();
    await button('Submit exam').click();
    await p.evaluate(() => { window.historyRows = [{ exam_id: 'a', percentage: 40, created_at: '2026-12-10' }, { exam_id: 'b', percentage: 55, created_at: '2026-12-20' }, { exam_id: 'test', percentage: 8.33, created_at: '2026-12-31' }]; });
    await button('Submit now').click();
    await p.waitForSelector('.reviewFeedback');
    const open = button('Download performance report (PDF)');
    assert.equal(await open.count(), 1);
    await open.click();
    await p.waitForSelector('dialog[open] iframe');
    const f = p.frameLocator('dialog[open] iframe');
    await f.locator('.rq').first().waitFor();
    console.log('cards in viewer:', await f.locator('.rq').count());
    console.log('who block:', (await f.locator('.who').innerText()).replace(/\n/g, ' | '));
    console.log('history chart present:', await f.locator('svg').count() > 3);
    console.log('in-frame buttons (should be 0 when embedded):', await f.locator('.bar').count());
    await p.screenshot({ path: '/tmp/viewer_desktop.png' });
    await p.evaluate(() => { document.querySelector('dialog iframe').contentWindow.print = () => { window.__printCalled = true; }; });
    await button('Download PDF').click();
    console.log('download triggered print in report frame:', await p.evaluate(() => window.__printCalled === true));
    await p.setViewportSize({ width: 390, height: 800 });
    await p.waitForTimeout(300);
    await p.screenshot({ path: '/tmp/viewer_mobile.png' });
    console.log('mobile h-scroll in frame:', await p.evaluate(() => { const d = document.querySelector('dialog iframe').contentDocument.documentElement; return d.scrollWidth > innerWidth + 2; }));
    await button('Close').click(); await p.waitForTimeout(300);
    console.log('dialog removed:', await p.locator('dialog[aria-label^="Performance"]').count() === 0, '| storage cleared:', await p.evaluate(() => localStorage.getItem('rm_exam_report')));
    console.log('page errors:', errors.length);
  } finally { await browser.close(); }
})();
