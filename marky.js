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
  const artwork = document.querySelector('.mascot img').src;
  image.src = artwork + '#' + mood;
  if (mood === 'sad') {
    image.addEventListener(
      'animationend',
      () => {
        image.src = artwork + '#hopeful';
      },
      { once: true },
    );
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

function practicePortrait(streak) {
  const mood = !streak ? 'thinking' : streak >= 10 ? 'perfect' : streak >= 5 ? 'cool' : 'excited';
  const portrait = markyPortrait(mood);
  if (streak >= 3) portrait.classList.add(streak >= 10 ? 'onFire' : 'glowing');
  return portrait;
}

function markyStatus(id, state) {
  const portrait = markyPortrait(
    state === 'loading' ? 'thinking' : state === 'welcome' ? 'happy' : 'hopeful',
  );
  portrait.classList.add(state === 'loading' ? 'markyLoading' : 'markyWaiting');
  $(id).prepend(portrait);
}

// The saved attempt is included in the history returned after submission.
function celebrateProgress(panel, percentage, attempts) {
  if (
    !panel ||
    !attempts?.length ||
    attempts.at(-1).percentage == null ||
    Number(attempts.at(-1).percentage) !== percentage
  )
    return;
  const previous = attempts.slice(0, -1).map((row) => Number(row.percentage ?? NaN));
  if (previous.some((value) => !Number.isFinite(value))) return;
  const best = previous.length > 0 && previous.every((value) => percentage > value);
  const gain = previous.length ? Number((percentage - previous.at(-1)).toFixed(2)) : 0;
  let note = 'First attempt on this exam!';
  if (previous.length) {
    if (gain > 0)
      note =
        'Up ' + gain + ' percentage ' + (gain === 1 ? 'point' : 'points') + ' since last time.';
    else if (gain === 0) note = 'You matched your last score.';
    else note = 'Last time you scored ' + previous.at(-1) + '%. Let’s review what changed.';
  }
  const details = panel.lastElementChild;
  if (best || gain > 0) {
    panel.firstElementChild.replaceWith(markyPortrait(best ? 'perfect' : 'happy'));
    details.querySelector('strong').textContent = best
      ? 'New personal best on this exam!'
      : 'You improved!';
    if (best) panel.classList.add('personalBest');
  }
  details.append(safeText('p', 'progressNote no-print', note));
}

function setupMarkyGreeting() {
  const button = $('greetMarky');
  const greeting = $('markyGreeting');
  const image = button.previousElementSibling;
  let timer,
    taps = 0;
  button.addEventListener('click', () => {
    clearTimeout(timer);
    taps++;
    greeting.textContent =
      taps === 1 ? 'Hi, I’m Marky!' : taps === 2 ? 'High five!' : 'Whoa, dizzy!';
    image.getAnimations().forEach((animation) => animation.cancel());
    if (!motionOff.matches) {
      const turns = taps >= 3 ? [0, 15, -15, 12, -9, 0] : [0, -6, 5, 0];
      image.animate(
        turns.map((angle) => ({ transform: 'rotate(' + angle + 'deg)' })),
        {
          duration: taps >= 3 ? 780 : 500,
          easing: 'ease-in-out',
        },
      );
    }
    timer = setTimeout(() => {
      greeting.textContent = '';
      taps = 0;
    }, 2200);
  });
}
setupMarkyGreeting();
