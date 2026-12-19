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
      // Signing in or out moves between pages, so the simulated account outlives each one.
      window.user = JSON.parse(sessionStorage.getItem('user') || '{"id":"a"}');
      window.role = sessionStorage.getItem('role') || 'admin';
      const students = [
        { id: 's1', full_name: 'Test One', email: 'one@example.invalid', class_course: '10' },
        { id: 's2', full_name: 'Test Two', email: 'two@example.invalid', class_course: '9' },
      ];
      const exams = [
        { id: '1', title: 'Test', published: false, duration_minutes: 15 },
        { id: '2', title: 'Published test', published: true, duration_minutes: 15 },
      ];
      for (let n = 3; n <= 12; n++)
        exams.push({ id: String(n), title: 'Draft ' + n, subject: 'Science', published: false });
      window.imported = { questions: [], answer_keys: [] };
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: { user } } }),
            getUser: async () => ({ data: { user } }),
            signOut: async () => {
              user = null;
              sessionStorage.setItem('user', 'null');
              return {};
            },
            onAuthStateChange() {},
          },
          rpc: async (name, args) => {
            if (name !== 'admin_write_questions') return {data:1};
            if (window.writeError) return {error:window.writeError};
            const {p_items,p_action}=args;
            if (p_action==='insert') {
              for (const {correct_option,explanation,...q} of p_items) {
                const id='new'+imported.questions.length;
                imported.questions.push({...q,id});
                imported.answer_keys.push({question_id:id,correct_option,explanation});
              }
            }
            return {data:p_items.length};
          },
          from(table) {
            let id,
              start,
              update,
              studentOnly,
              blocked = false;
            const data = () =>
              ({
                attempts: [
                  {
                    student_id: 's1',
                    exam_id: '1',
                    score: 0,
                    total_marks: 10,
                    percentage: 0,
                    exams: { title: 'Test' },
                  },
                  {
                    student_id: 's1',
                    exam_id: '2',
                    score: 8,
                    total_marks: 10,
                    percentage: '80',
                    exams: { title: 'Second' },
                  },
                  {
                    student_id: 's2',
                    exam_id: '2',
                    score: null,
                    total_marks: 10,
                    percentage: null,
                    exams: { title: 'Second' },
                  },
                ],
                profiles: studentOnly
                  ? students.filter((s) => !id || s.id === id).map((s) => Object.assign(s, update))
                  : { role },
                exams: id ? exams.find((e) => e.id === id) : exams,
                questions: [
                  {
                    id: '1',
                    question_text: 'Question one',
                    display_order: 1,
                    option_a: 'One',
                    option_b: 'Two',
                    option_c: 'Three',
                    option_d: 'Four',
                    marks: 1,
                  },
                  ...imported.questions,
                ],
                answer_keys: [{ question_id: '1', correct_option: 1 }, ...imported.answer_keys],
                study_materials: [{ title: 'Draft notes', is_published: false }],
              })[table] || [];
            return {
              insert(rows) {
                update = rows;
                return this;
              },
              delete() {
                update = 'remove';
                return this;
              },
              update(fields) {
                update = fields;
                if (table === 'exams' && fields.title) return this;
                blocked = table !== 'profiles' || !window.allowEdit;
                return this;
              },
              select() {
                return this;
              },
              eq(k, v) {
                if (k === 'role') studentOnly = v === 'student';
                else if (k !== 'published') id = v;
                return this;
              },
              range(offset) {
                start = offset;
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
                if (Array.isArray(update)) {
                  const rows = update.map((r, i) => ({ ...r, id: 'new' + i }));
                  imported[table].push(...rows);
                  return cb({ data: rows.reverse() });
                }
                if (table === 'attempts' && id === '3') return cb({ count: 0 });
                if (table === 'exams' && update === 'remove')
                  return cb({
                    data: exams.splice(
                      exams.findIndex((e) => e.id === id),
                      1,
                    ),
                  });
                if (table === 'exams' && update?.title)
                  return cb({ data: [Object.assign(data(), update)] });
                const rows = blocked ? [] : data();
                cb({
                  count: rows.length ?? 1,
                  data: start == null ? rows : rows.slice(start, start + 1),
                });
              },
            };
          },
        }),
      };
    });
    await p.goto('file://' + process.cwd() + '/admin.html');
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
    await p.getByText('Edit profile', { exact: true }).click();
    await p.fill('#studentName', 'Edited');
    await p.click('#studentSave');
    await p.waitForSelector('#studentFeedback:not(:empty)');
    assert(await p.isVisible('#studentEditor'));
    await p.evaluate(() => (window.allowEdit = true));
    await p.click('#studentSave');
    await p.waitForSelector('#studentEditor', { state: 'hidden' });
    assert.match(await p.innerText('#studentsList'), /Edited/);
    await p.getByText('View performance', { exact: true }).click();
    await p.waitForSelector('#performanceList .manageRow');
    assert.equal(await p.inputValue('#reportStudent'), 's1');
    assert.match(await p.innerText('#performanceSummary'), /Average 40.0%/);
    await p.selectOption('#reportStudent', '');
    await p.selectOption('#reportExam', '2');
    assert.match(await p.innerText('#performanceSummary'), /Average 80.0%/);
    assert.equal(await p.locator('#performanceList .manageRow').count(), 2);
    await p.selectOption('#reportExam', '');
    await p.selectOption('#reportOrder', 'high');
    assert.match(await p.locator('#performanceList .manageRow').first().innerText(), /80%/);
    for (const width of [320, 390, 768, 1080, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        'performance ' + width,
      );
    }
    await p.click('.desktop [data-page=overview]');
    assert.equal(await p.innerHTML('#performanceList'), '');
    await p.click('#overview [data-page=admin]');
    await p.click('#examPager button:last-child');
    assert.match(await p.innerText('#examPager'), /11–12/);
    await p.fill('#examQuery', 'science');
    assert.equal(await p.locator('#adminExamSelect option').count(), 11);
    await p.selectOption('#examState', 'published');
    assert.match(await p.innerText('#examPager'), /No matching/);
    await p.fill('#examQuery', '');
    assert.equal(await p.locator('#adminExamSelect option').count(), 2);
    await p.selectOption('#examState', '');
    await p.selectOption('#adminExamSelect', '1');
    await p.waitForSelector('#questionEditor');
    await p.click('#editDraft summary');
    await p.fill('#editExamDuration', '301');
    await p.click('#saveDraft');
    await p.waitForSelector('#draftMessage.isError');
    await p.fill('#editExamDuration', '35');
    await p.fill('#editExamTitle', 'Revised');
    await p.click('#saveDraft');
    await p.waitForSelector('#editDraft:not([open])');
    assert.match(await p.innerText('#adminSelectedExamInfo'), /Revised.*35/);
    await p.click('#editDraft summary');
    await p.click('#deleteDraft');
    assert.match(await p.innerText('#draftMessage'), /Deletion blocked/);
    await p.click('#editDraft summary');
    await p.click('#publishExam');
    await p.waitForSelector('#adminPublishMessage.isError');
    assert(await p.isVisible('#questionEditor'));
    await p.click('#bulkDraft summary');
    const csv = (rows) =>
      p.setInputFiles('#csvFile', {
        name: 'test.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(
          'question,option_a,option_b,option_c,option_d,answer,marks,explanation\r\n' + rows,
        ),
      });
    await csv('Bad,a,b,c,d,E,1,');
    await p.waitForSelector('#csvMessage.isError:not(:empty)');
    assert(!(await p.isVisible('#csvImport')));
    const valid = '"Question, two",A,B,C,D,A,2,"line 1\nline 2"\r\nQuestion three,a,b,c,d,D,1,';
    await csv(valid);
    await p.waitForSelector('#csvImport');
    assert.equal(await p.locator('#csvReview .manageRow').count(), 2);
    await p.evaluate(()=>window.writeError={message:'Key rejected',code:'23514'});
    await p.click('#csvImport');
    assert.match(await p.innerText('#csvMessage'),/Key rejected/);
    assert.equal(await p.evaluate(()=>imported.questions.length),0);
    await p.evaluate(()=>window.writeError=null);
    await p.click('#csvImport');
    await p.waitForSelector('#adminPublishMessage.isSuccess');
    assert.deepEqual(
      await p.evaluate(() => imported.answer_keys.map((k) => [k.question_id, k.correct_option])),
      [
        ['new0', 0],
        ['new1', 3],
      ],
    );
    await p.click('#bulkDraft summary');
    await csv(valid);
    await p.click('#csvImport');
    assert.match(await p.innerText('#csvMessage'), /already exists/);
    await p.click('#bulkDraft summary');
    await p.click('#previewExam');
    await p.waitForSelector('#examPreview[open]');
    assert.equal(await p.locator('#previewPaper .examQuestion').count(), 3);
    assert.equal(await p.locator('#previewPaper .answerOption').count(), 12);
    assert.doesNotMatch(await p.innerText('#previewPaper'), /Correct answer|Submit examination|line 2/);
    await p.setViewportSize({ width: 320, height: 740 });
    assert(await p.locator('#examPreview').evaluate((d) => d.scrollWidth <= d.clientWidth));
    await p.click('#previewPaper .examNav a:last-child');
    await p.click('#preview-q-2 input');
    await p.locator('#preview-q-2 input').last().check();
    assert.match(await p.innerText('#previewProgress'), /1 of 3/);
    await p.keyboard.press('Escape');
    assert.equal(await p.innerHTML('#previewPaper'), '');
    await p.click('#previewExam');
    await p.waitForSelector('#examPreview[open]');
    assert.equal(await p.locator('#previewPaper :checked').count(), 0);
    await p.click('#closePreview');
    await p.click('#createDraft summary');
    for (const width of [320, 390, 768, 1280]) {
      await p.setViewportSize({ width, height: 800 });
      assert(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), '' + width);
    }
    await p.selectOption('#adminExamSelect', '3');
    await p.click('#editDraft summary');
    p.once('dialog', (d) => d.dismiss());
    await p.click('#deleteDraft');
    assert.equal(await p.inputValue('#adminExamSelect'), '3');
    p.once('dialog', (d) => d.accept());
    await p.click('#deleteDraft');
    await p.waitForSelector('#publishControls[hidden]', { state: 'attached' });
    assert.equal(await p.locator('#adminExamSelect option[value="3"]').count(), 0);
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
    await p.waitForURL(/index\.html#account$/);
    await p.waitForSelector('#account.active');
    assert.equal(await p.locator('#adminQuestionList').count(), 0);
    await p.evaluate(() => {
      sessionStorage.setItem('user', '{"id":"s"}');
      sessionStorage.setItem('role', 'student');
    });
    // Students who open an administration address are sent back to the student site.
    for (const page of ['admin.html', 'analytics.html']) {
      await p.goto('file://' + process.cwd() + '/' + page);
      await p.waitForURL(/index\.html$/);
      await p.waitForSelector('#home.active');
    }
    await p.evaluate(() => showPage('dashboard'));
    assert(await p.isVisible('#dashboardStats'));
    assert.deepEqual(errors, []);
    console.log('passed');
  } finally {
    await browser.close();
  }
}
run();
