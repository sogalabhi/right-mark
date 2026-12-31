'use strict';
// Countdown for RIGHT MARK Quiz 2027. Uses the device clock, so it is a guide only.
// The quiz page itself decides whether a student may start.
(() => {
  const box = document.getElementById('quizFeature');
  if (!box) return;
  const START = Date.parse('2027-01-01T00:00:00+05:30');
  const END = Date.parse('2027-01-02T00:00:00+05:30');
  const message = document.getElementById('quizCountdownMessage');
  const units = document.getElementById('quizUnits');
  const status = document.getElementById('quizCountdownStatus');
  const parts = {d: 'quizDays', h: 'quizHours', m: 'quizMinutes', s: 'quizSeconds'};
  const text = {
    before: 'RIGHT MARK Quiz 2027 begins in',
    live: 'The competition is live!',
    closed: 'The competition is closed.',
  };
  let state = '';
  let timer = 0;
  function tick() {
    const now = Date.now();
    const next = now >= END ? 'closed' : now >= START ? 'live' : 'before';
    if (next !== state) {
      const first = state === '';
      state = next;
      box.dataset.state = state;
      message.textContent = text[state];
      units.hidden = state !== 'before';
      // Announce only when the state changes, never every second.
      if (!first) status.textContent = text[state];
    }
    if (state === 'before') {
      const left = Math.max(0, Math.ceil((START - now) / 1000));
      document.getElementById(parts.d).textContent = Math.floor(left / 86400);
      document.getElementById(parts.h).textContent = String(Math.floor((left % 86400) / 3600)).padStart(2, '0');
      document.getElementById(parts.m).textContent = String(Math.floor((left % 3600) / 60)).padStart(2, '0');
      document.getElementById(parts.s).textContent = String(left % 60).padStart(2, '0');
    } else if (state === 'closed') {
      clearInterval(timer);
    }
  }
  tick();
  timer = setInterval(tick, 1000);
})();
