'use strict';

const markyReactions = [
  [-Infinity, 'sad', 'Tough round. Let’s review one question at a time.'],
  [21, 'thinking', 'Let’s look at the tricky ones together.'],
  [41, 'hopeful', 'You’re getting there!'],
  [61, 'happy', 'Nice work! Keep going.'],
  [76, 'excited', 'Great work! High five!'],
  [90, 'amazed', 'Wow, so close to perfect!'],
  [100, 'perfect', 'Perfect! Every mark counts.'],
];

function markyPortrait(mood) {
  const image = document.createElement('img');
  image.className = 'markyPortrait no-print';
  image.alt = '';
  const artwork = document.querySelector('.mascot').src;
  image.src = artwork + '#' + mood;
  if (mood === 'sad') {
    image.addEventListener('animationend', () => {
      image.src = artwork + '#hopeful';
    }, { once: true });
  }
  image.dataset.mood = mood;
  return image;
}

function scoreReaction(percentage, score) {
  const [, mood, message] = markyReactions.findLast(([limit]) => percentage >= limit);
  const panel = safeText('div', 'scoreReaction', '');
  const details = safeText('div', '', '');
  details.append(safeText('strong', 'no-print', message), score);
  panel.append(markyPortrait(mood), details);
  return panel;
}

// A shared, keyboard-accessible answer group for practice and timed questions.
function questionCard(q, index, total, name, selected, onSelect) {
  const card = document.createElement('section');
  card.className = 'mcqCard';
  const meta = safeText('div', 'mcqMeta', `Question ${index + 1} of ${total}`);
  meta.append(safeText('span', 'small', `${q.marks} mark${Number(q.marks) === 1 ? '' : 's'}`));
  const question = safeText('h3', 'mcqTitle', q.question_text);
  question.id = name + 'Title';
  question.tabIndex = -1;
  const group = document.createElement('div');
  group.className = 'mcqChoices';
  group.setAttribute('role', 'radiogroup');
  group.setAttribute('aria-labelledby', question.id);
  [q.option_a, q.option_b, q.option_c, q.option_d].forEach((option, i) => {
    const label = document.createElement('label');
    label.className = 'mcqChoice';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = name;
    radio.value = String(i);
    radio.checked = selected === i;
    radio.addEventListener('change', () => onSelect(i));
    label.append(radio, safeText('span', 'mcqLetter', 'ABCD'[i]), safeText('span', '', option));
    group.append(label);
  });
  card.append(meta, question, group);
  return card;
}

const practiceResponses = new Map();
function jumpToQuestion(card) {
  card.querySelector('h3').focus({ preventScroll: true });
  $('practiceQuestionHost').scrollIntoView({ block: 'start' });
}
function buildNavigator(total, go, legend) {
  const map = document.createElement('details');
  map.className = 'questionMap';
  map.open = matchMedia('(min-width:800px)').matches;
  const summary = safeText('summary', '', 'Jump to question');
  const numbers = safeText('div', 'questionNumbers', '');
  numbers.setAttribute('role', 'group');
  numbers.setAttribute('aria-label', 'Question numbers');
  for (let i = 0; i < total; i++) {
    appendAction(
      numbers,
      String(i + 1),
      () => {
        if (!matchMedia('(min-width:800px)').matches) map.open = false;
        go(i);
      },
      'questionNumber',
    );
  }
  map.append(summary, numbers, safeText('p', 'small mapKey', legend));
  map.addEventListener('toggle', () => {
    if (!map.open) return;
    const here = numbers.querySelector('[aria-current=true]');
    if (here) numbers.scrollTop = here.offsetTop - numbers.clientHeight / 2;
  });
  return map;
}
function markNumber(button, index, current, state, flagged = false) {
  button.setAttribute('aria-current', String(index === current));
  button.dataset.state = state;
  button.classList.toggle('flagged', flagged);
  button.setAttribute('aria-label', `Question ${index + 1}, ${state}${flagged ? ', flagged' : ''}`);
}
function renderPracticeQuestion(index = 0, focus = false) {
  practiceIndex = index;
  const total = practiceQuestions.length;
  const host = $('practiceQuestionHost');
  const checked = [...practiceResponses.values()].filter((r) => r.result);
  const correct = checked.filter((r) => r.result.is_correct).length;
  $('practiceProgress').firstElementChild.style.width = `${(checked.length * 100) / total}%`;
  $('practiceMessage').hidden = true;
  host.replaceChildren();
  if (index === total) {
    const title = safeText('h3', '', 'Practice complete');
    title.tabIndex = -1;
    const actions = safeText('div', 'practiceActions', '');
    appendAction(actions, 'Review questions', () => renderPracticeQuestion(0, true));
    appendAction(
      actions,
      'Practise again',
      () => {
        practiceResponses.clear();
        renderPracticeQuestion(0, true);
      },
      'primary',
    );
    host.append(
      title,
      scoreReaction((correct * 100) / total, safeText('p', '', `${correct} of ${total} correct · ${total - correct} incorrect`)),
      actions,
    );
    title.focus();
    return;
  }
  const question = practiceQuestions[index];
  const response = practiceResponses.get(index) || {};
  practiceResponses.set(index, response);
  const go = (i) => renderPracticeQuestion(i, true);
  const map = buildNavigator(total, go, '✓ Correct · × Incorrect · Blue = selected');
  const buttons = map.querySelector('.questionNumbers').children;
  function updateMap(i) {
    const r = practiceResponses.get(i);
    const state = r?.result
      ? r.result.is_correct
        ? 'correct'
        : 'incorrect'
      : r?.choice !== undefined
        ? 'selected'
        : 'unanswered';
    markNumber(buttons[i], i, index, state);
  }
  practiceQuestions.forEach((_, i) => updateMap(i));
  const card = questionCard(question, index, total, 'practiceChoice', response.choice, (i) => {
    response.choice = i;
    check.disabled = false;
    feedback.textContent = '';
    updateMap(index);
  });
  const feedback = safeText('div', 'status', '');
  feedback.id = 'practiceFeedback';
  feedback.setAttribute('role', 'status');
  const actions = safeText('div', 'mcqActions', '');
  appendAction(actions, 'Previous', () => go(index - 1)).disabled = index === 0;
  const check = appendAction(
    actions,
    'Check answer',
    async () => {
      if (response.result || response.pending || response.choice === undefined) return;
      response.pending = true;
      const request = practiceCheckRequest;
      setBusy(true);
      try {
        const { data, error } = await sb.rpc('check_practice_answer', {
          p_question_id: question.id,
          p_selected_option: response.choice,
        });
        if (request !== practiceCheckRequest) return;
        if (error || !data || data.correct_option == null)
          throw error || new Error('No answer returned.');
        response.result = data;
        recordActivity('practice');
      } catch (e) {
        response.error = e.message || 'Could not check your answer.';
      } finally {
        response.pending = false;
        if (request === practiceCheckRequest && $('practice').classList.contains('active')) {
          renderPracticeQuestion(practiceIndex);
          if (index === practiceIndex) {
            const message = $('practiceFeedback');
            message.tabIndex = -1;
            message.focus();
          }
        }
      }
    },
    'primary',
  );
  check.disabled = response.choice === undefined;
  const last = index === total - 1;
  const pending = practiceQuestions.findIndex(
    (_, i) => i !== index && !practiceResponses.get(i)?.result,
  );
  const finished = checked.length === total;
  const target = !last ? index + 1 : finished ? total : pending;
  if (finished && !last) appendAction(actions, 'Summary', () => go(total));
  const next = appendAction(
    actions,
    !last ? 'Next' : finished ? 'See summary' : 'Next unchecked',
    () => go(target),
    response.result ? 'primary' : 'outline',
  );
  next.id = 'practiceNext';
  next.disabled = target < 0;
  function setBusy(busy) {
    check.disabled = busy;
    check.textContent = busy ? 'Checking…' : 'Check answer';
    card.querySelectorAll('input').forEach((el) => (el.disabled = busy));
  }
  if (response.pending) setBusy(true);
  if (response.result) {
    check.hidden = true;
    const result = response.result;
    const right = Number(result.correct_option);
    card.querySelectorAll('input').forEach((radio, i) => {
      radio.disabled = true;
      if (i === right || i === response.choice) {
        const good = i === right;
        radio.parentElement.classList.add(good ? 'rightChoice' : 'wrongChoice');
        radio.parentElement.append(safeText('strong', 'choiceNote', good ? 'Correct' : 'Your choice'));
      }
    });
    feedback.classList.add(result.is_correct ? 'isSuccess' : 'isError');
    const answer = safeText('section', '', '');
    feedback.append(markyPortrait(result.is_correct ? 'excited' : 'thinking'), answer);
    answer.append(
      safeText('strong', '', result.is_correct ? 'Correct!' : `Correct answer · ${'ABCD'[right]}`),
    );
    if (result.explanation) answer.append(safeText('div', '', result.explanation));
  } else if (response.error && !response.pending) {
    feedback.textContent = response.error + ' Try again.';
    feedback.classList.add('isError');
  }
  card.append(feedback, actions);
  const panel = safeText('aside', 'paperMap', '');
  panel.append(safeText('div', 'mcqMeta', `${checked.length} of ${total} checked`), map);
  host.append(card, panel);
  if (focus) jumpToQuestion(card);
}
let examIndex = 0;
const flaggedQuestions = new Set();

function renderOnlineExam() {
  const host = $('examRunner');
  examIndex = 0;
  flaggedQuestions.clear();
  host.classList.remove('evaluated');
  host.innerHTML = `
    <div class="paperHeader">
      <div><h3 id="paperTitle"></h3><div class="small" id="paperInfo"></div></div>
      <div class="paperClock"><span>Time left</span><strong id="onlineExamTimer" role="timer"></strong></div>
    </div>
    <div class="progressTrack"><span id="examProgress"></span></div>
    <div id="examAlert" class="status" role="status"></div>
    <div class="paperBody">
      <div id="liveQuestion"></div>
      <aside class="paperMap">
        <div class="mcqMeta" id="onlineAnsweredCount"></div>
        <button class="gold" id="submitPaper" aria-haspopup="dialog">Submit exam</button>
      </aside>
    </div>`;
  $('paperTitle').textContent = activeOnlineExam.title;
  const marks = onlineQuestions.reduce((sum, q) => sum + Number(q.marks), 0);
  $('paperInfo').textContent =
    `${onlineQuestions.length} questions · ${marks} marks · ${activeOnlineExam.duration_minutes} minutes`;
  const map = buildNavigator(
    onlineQuestions.length,
    showExamQuestion,
    'Blue = answered · Yellow dot = flagged',
  );
  map.id = 'questionMap';
  map.querySelector('.questionNumbers').id = 'questionNumbers';
  $('submitPaper').before(map);
  $('submitPaper').onclick = openSubmitConfirmation;
  updateOnlineTimeLeft();
  showExamQuestion(0, false);
}

function updateExamMap() {
  const count = Object.keys(onlineSelections).length;
  const total = onlineQuestions.length;
  $('onlineAnsweredCount').textContent = `${count} of ${total} answered`;
  $('examProgress').style.width = `${(100 * count) / total}%`;
  Array.from($('questionNumbers').children).forEach((button, i) => {
    const answered = onlineSelections[onlineQuestions[i].id] !== undefined;
    const flagged = flaggedQuestions.has(i);
    markNumber(button, i, examIndex, answered ? 'answered' : 'unanswered', flagged);
  });
}

function showExamQuestion(index, focus = true) {
  if (!activeOnlineExam || onlineSubmitting) return;
  examIndex = index;
  const q = onlineQuestions[index];
  const total = onlineQuestions.length;
  const card = questionCard(q, index, total, 'examChoice', onlineSelections[q.id], (i) => {
    if (onlineDeadline <= Date.now()) return refreshOnlineTimer();
    onlineSelections[q.id] = i;
    clear.disabled = false;
    updateExamMap();
  });
  const tools = safeText('div', 'mcqTools', '');
  const flag = appendAction(
    tools,
    '',
    () => {
      if (flaggedQuestions.has(index)) flaggedQuestions.delete(index);
      else flaggedQuestions.add(index);
      updateFlag();
      updateExamMap();
    },
    'textAction',
  );
  function updateFlag() {
    flag.textContent = flaggedQuestions.has(index) ? 'Remove flag' : 'Flag for review';
    flag.setAttribute('aria-pressed', String(flaggedQuestions.has(index)));
  }
  updateFlag();
  const clear = appendAction(
    tools,
    'Clear answer',
    () => {
      if (onlineDeadline <= Date.now()) return refreshOnlineTimer();
      delete onlineSelections[q.id];
      card.querySelectorAll('input').forEach((input) => (input.checked = false));
      clear.disabled = true;
      updateExamMap();
    },
    'textAction',
  );
  clear.disabled = onlineSelections[q.id] === undefined;
  const actions = safeText('div', 'mcqActions', '');
  appendAction(actions, 'Previous', () => showExamQuestion(index - 1)).disabled = !index;
  if (index + 1 < total)
    appendAction(actions, 'Next question', () => showExamQuestion(index + 1), 'primary');
  else appendAction(actions, 'Review & submit', openSubmitConfirmation, 'primary');
  card.append(tools, actions);
  $('liveQuestion').replaceChildren(card);
  updateExamMap();
  if (onlineDeadlineHandled) lockExamInputs(true);
  if (focus) {
    card.querySelector('h3').focus({ preventScroll: true });
    $('examRunner').scrollIntoView({ block: 'start' });
  }
}

function lockExamInputs(locked) {
  $('liveQuestion').inert = locked;
  $('questionMap').inert = locked;
}
