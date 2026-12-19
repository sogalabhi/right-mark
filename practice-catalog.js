'use strict';

// These original imports have no subject or chapter metadata. An admin's saved
// subject always takes precedence over the legacy classification.
const legacyBanks = new Map([
  ['81fd88f0-e67c-4870-8a31-19d17b5ecfc2', ['Geography']],
  ['d66f3cf4-7fda-4d5d-91ce-42a0121cf3ec', ['Indian Polity']],
  ['69a661c9-ce6f-4e93-8ed0-dd7f3cebbb42', ['Social Science', 1]],
  ['bdc0206a-edbe-4ab6-9f49-031adf3402a7', ['Social Science', 2]],
  ['0b731454-31be-47d1-9331-54c2dde9dcda', ['Social Science', 3]],
  ['49c165da-9612-497e-95ca-2ea8f9450987', ['Social Science', 4]],
]);
const subjectNames = Array.from(
  document.querySelectorAll('.subjectList [data-subject]'),
  (el) => el.dataset.subject,
);
const subjectKey = (text) =>
  (text || '').trim().toLowerCase().replace(/&/g, ' and ').replace(/\s+/g, ' ');
const canonicalSubjects = new Map(subjectNames.map((name) => [subjectKey(name), name]));
canonicalSubjects.set('maths', 'Mathematics');
canonicalSubjects.set('math', 'Mathematics');
canonicalSubjects.set('polity', 'Indian Polity');
canonicalSubjects.set('social studies', 'Social Science');

function practiceSubject(bank) {
  const label = bank.subject?.trim();
  if (!label) return legacyBanks.get(bank.id)?.[0] || 'Other subjects';
  const key = subjectKey(label);
  if (/^social science\s*[-–—:/]/.test(key)) return 'Social Science';
  if (bank.education_level === 'competitive' && ['english', 'kannada'].includes(key))
    return canonicalSubjects.get('general ' + key);
  return canonicalSubjects.get(key) || label;
}

function bankChapter(bank) {
  const number = !bank.subject?.trim() && legacyBanks.get(bank.id)?.[1];
  return bank.chapter?.trim() || (number ? 'Chapter ' + number : '');
}

let practiceCatalog = [];
let activeBank = null;

function resetPracticeCatalog() {
  practiceCatalog = [];
  activeBank = null;
  $('practiceBrowser').replaceChildren();
}

function catalogHeading(title, action, onClick) {
  const heading = safeText('div', 'bankHeading', '');
  const name = safeText('h3', '', title);
  name.tabIndex = -1;
  heading.append(name);
  if (action) appendAction(heading, action, onClick, 'bankLink');
  $('practiceBrowser').replaceChildren(heading);
  return name;
}

function catalogButton(title, detail, action) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'bankChoice';
  const copy = safeText('span', 'bankCopy', '');
  copy.append(safeText('strong', '', title));
  if (detail) copy.append(safeText('span', 'small', detail));
  const arrow = safeText('span', 'bankArrow', '→');
  arrow.setAttribute('aria-hidden', 'true');
  row.append(copy, arrow);
  row.onclick = action;
  return row;
}

function showBankList(subject = '', focus = false) {
  practiceLoadRequest++;
  $('practiceProgress').hidden = true;
  $('practiceMessage').hidden = true;
  $('practiceQuestionHost').replaceChildren();
  const browser = $('practiceBrowser');
  const heading = catalogHeading(subject || 'Choose a subject', subject ? 'All subjects' : '', () =>
    showBankList('', true),
  );
  const counts = new Map();
  for (const bank of practiceCatalog) counts.set(bank.group, (counts.get(bank.group) || 0) + 1);
  const list = safeText('div', subject ? 'bankChoices chapters' : 'bankChoices', '');
  if (!subject) {
    for (const name of [...counts.keys()].sort((a, b) => a.localeCompare(b))) {
      const n = counts.get(name);
      list.append(
        catalogButton(name, n === 1 ? '1 question bank' : n + ' question banks', () =>
          showBankList(name, true),
        ),
      );
    }
  } else {
    const banks = practiceCatalog.filter((bank) => bank.group === subject);
    banks.sort((a, b) =>
      (bankChapter(a) || a.title).localeCompare(bankChapter(b) || b.title, 'en', { numeric: true }),
    );
    for (const bank of banks) {
      const chapter = bankChapter(bank);
      const number = chapter.match(/^Chapter\s+\d+\b/i)?.[0];
      // Keep the full saved title on the question screen. Avoid repeating it in the list.
      const title = number
        ? bank.title
            .replace(/^SSLC Test\s*\d*\s*[-–—]\s*/i, '')
            .replace(/\s*(?:[-–—]\s*Chapter\s+\d+|\(Chapter\s+\d+\))$/i, '') || bank.title
        : bank.title;
      const detail = [number, bank.class_level].filter(Boolean);
      if (!number && chapter && !subjectKey(bank.title).includes(subjectKey(chapter)))
        detail.push(chapter);
      const selected = activeBank?.id === bank.id && practiceQuestions.length;
      if (selected) detail.unshift('Resume practice');
      list.append(catalogButton(title, detail.join(' · '), () => openPracticeBank(bank)));
    }
  }
  if (list.children.length) browser.append(list);
  else {
    practiceMessage(
      subject
        ? 'No published question banks for ' + subject + ' yet.'
        : 'No question banks have been published yet.',
    );
    markyStatus('practiceMessage', 'empty');
    appendAction(browser, 'Check again', () => loadPracticeExams(subject, true));
  }
  if (focus) heading.focus();
}

function openPracticeBank(bank) {
  catalogHeading(bank.title, 'Change chapter', () => showBankList(bank.group, true));
  $('practiceBrowser').prepend(safeText('div', 'bankSubject', bank.group));
  if (activeBank?.id === bank.id && practiceQuestions.length) {
    $('practiceProgress').hidden = false;
    renderPracticeQuestion(practiceIndex, true);
    return;
  }
  activeBank = bank;
  startPracticeBank(bank.id);
}
