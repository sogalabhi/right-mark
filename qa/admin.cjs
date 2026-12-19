// Run from the project root with Playwright and Chromium installed. All backend calls are simulated.
const { chromium } = require('playwright'),
  assert = require('node:assert/strict');
async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const p = await browser.newPage();
    p.setDefaultTimeout(3000);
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
    await p.route('https://cdn.jsdelivr.net/**', (route) =>
      route.fulfill({ contentType: 'application/javascript', body: '' }),
    );
    await p.addInitScript(() => {
      window.user = { id: 'a' };
      window.role = 'admin';
      const students = [
        { id: 's1', full_name: 'Test One', email: 'one@example.invalid', class_course: '10' },
        { id: 's2', full_name: 'Test Two', email: 'two@example.invalid', class_course: '9' },
      ];
      const exams = [
        { id: '1', title: 'Test', published: false, duration_minutes: 15 },
        { id: '2', title: 'Published test', published: true, duration_minutes: 15 },
      ];
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: { user } } }),
            getUser: async () => ({ data: { user } }),
            signOut: async () => {
              user = null;
              return {};
            },
            onAuthStateChange() {},
          },
          rpc: async () => ({ data: 1 }),
          from(table) {
            let id,
              update,
              studentOnly,
              blocked = false;
            const data = () =>
              ({
                profiles: studentOnly
                  ? students.filter((s) => !id || s.id === id).map((s) => Object.assign(s, update))
                  : { role },
                exams: id ? exams.find((e) => e.id === id) : exams,
                questions: [{ id: '1', question_text: 'Question one' }],
                answer_keys: [{ question_id: '1', correct_option: 1 }],
                study_materials: [{ title: 'Draft notes', is_published: false }],
              })[table] || [];
            return {
              update(fields) {
                update = fields;
                blocked = table !== 'profiles' || !window.allowEdit;
                return this;
              },
              select() {
                return this;
              },
              eq(k, v) {
                if (k === 'role') studentOnly = v === 'student';
                else id = v;
                return this;
              },
              range() {
                return this;
              },
              order() {
                return this;
              },
              in() {
                return this;
              },
              limit() {
                return this;
              },
              single() {
                return this;
              },
              maybeSingle() {
                return this;
              },
              then(cb) {
                cb({ count: 2, data: blocked ? [] : data() });
              },
            };
          },
        }),
      };
    });
    await p.goto('file://' + process.cwd() + '/index.html');
    await p.waitForSelector('#overview.active');
    await p.waitForSelector('#overviewStats .stat');
    assert.equal(await p.locator('#overviewStats .stat').count(), 6);
    assert.doesNotMatch(await p.innerText('body'), /Online tests|Practice|Dashboard|Results/);
    for (const id of ['tests', 'practice', 'dashboard', 'account', 'home', 'materials', 'results']) {
      await p.evaluate((id) => showPage(id), id);
      assert(await p.isVisible('#overview'));
      assert.equal(await p.locator('nav [data-page=' + id + ']:visible').count(), 0);
    }
    await p.click('#overview [data-page=students]');
    await p.waitForSelector('#studentsList .manageRow');
    assert.equal(await p.locator('#studentsList .manageRow').count(), 2);
    await p.selectOption('#studentCourse', '10');
    assert.equal(await p.locator('#studentsList .manageRow').count(), 1);
    await p.fill('#studentQuery', 'two@');
    assert.equal(await p.locator('#studentsList .manageRow').count(), 0);
    await p.fill('#studentQuery', 'one@');
    await p.click('#studentsList button');
    await p.fill('#studentName', 'Edited');
    await p.click('#studentSave');
    await p.waitForSelector('#studentFeedback:not(:empty)');
    assert(await p.isVisible('#studentEditor'));
    await p.evaluate(() => (window.allowEdit = true));
    await p.click('#studentSave');
    await p.waitForSelector('#studentEditor', { state: 'hidden' });
    assert.match(await p.innerText('#studentsList'), /Edited/);
    await p.click('.desktop [data-page=overview]');
    await p.click('#overview [data-page=admin]');
    await p.selectOption('#adminExamSelect', '1');
    await p.waitForSelector('#questionEditor');
    await p.click('#publishExam');
    await p.waitForSelector('#adminPublishMessage.isError');
    assert(await p.isVisible('#questionEditor'));
    await p.click('#createDraft summary');
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '' + width);
    }
    await p.selectOption('#adminExamSelect', '2');
    await p.waitForSelector('#unpublishExam');
    assert(!(await p.isVisible('#questionEditor')));
    await p.setViewportSize({ width: 375, height: 780 });
    await p.click('#menuToggle');
    assert.doesNotMatch(await p.innerText('#drawer'), /Online tests|Practice|Dashboard|Results/);
    await p.click('#drawer [data-page=uploads]');
    await p.waitForSelector('#materialsManageList .manageRow');
    await p.click('#uploads summary');
    assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await p.goBack();
    await p.waitForSelector('#admin.active');
    await p.click('#menuToggle');
    await p.click('#drawerAccount button:last-child');
    await p.waitForSelector('#home.active');
    assert.equal(await p.innerHTML('#adminQuestionList'), '');
    await p.evaluate(async () => {
      role = 'student';
      user = { id: 's' };
      await updateSession();
      showPage('admin');
    });
    assert(await p.isVisible('#home'));
    await p.evaluate(() => showPage('dashboard'));
    assert(await p.isVisible('#dashboardStats'));
    assert.deepEqual(errors, []);
    console.log('passed');
  } finally {
    await browser.close();
  }
}
run();
