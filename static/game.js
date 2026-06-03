// TypoRace Voice - Game Client

let gameState = null;
let phrase = '';
let players = [];
let humanProgress = '';
let gameActive = false;
let intervalId = null;

const titleScreen = document.getElementById('title-screen');
const gameScreen = document.getElementById('game-screen');
const overlay = document.getElementById('gameover-overlay');
const phraseText = document.getElementById('phrase-text');
const typingInput = document.getElementById('typing-input');
const wpmDisplay = document.getElementById('wpm-display');
const accuracyDisplay = document.getElementById('accuracy-display');
const playersProgressDiv = document.getElementById('players-progress');
const startBtn = document.getElementById('start-btn');
const submitScoreBtn = document.getElementById('submit-score-btn');
const playAgainBtn = document.getElementById('play-again-btn');
const initialsInput = document.getElementById('initials-input');
const finalWpm = document.getElementById('final-wpm');
const finalAccuracy = document.getElementById('final-accuracy');
const leaderboardDiv = document.getElementById('leaderboard');

startBtn.addEventListener('click', startGame);
submitScoreBtn.addEventListener('click', submitScore);
playAgainBtn.addEventListener('click', resetToTitle);

typingInput.addEventListener('input', onType);

function startGame() {
  fetch('/start', { method: 'POST' })
    .then(res => res.json())
    .then(data => {
      phrase = data.phrase;
      players = data.players;
      humanProgress = '';
      gameActive = true;
      titleScreen.classList.add('hidden');
      gameScreen.classList.remove('hidden');
      overlay.classList.add('hidden');
      phraseText.textContent = phrase;
      typingInput.value = '';
      typingInput.disabled = false;
      typingInput.focus();
      renderPlayers();
      updateStats();
      // Start polling for AI updates every 500ms
      if (intervalId) clearInterval(intervalId);
      intervalId = setInterval(pollUpdate, 500);
    });
}

function onType(e) {
  if (!gameActive) return;
  const typed = typingInput.value;
  // Only allow correct next character
  let valid = '';
  for (let i = 0; i < typed.length; i++) {
    if (i < phrase.length && typed[i] === phrase[i]) {
      valid += typed[i];
    } else {
      // error - we don't add, but we track via server
      // We'll just keep the valid part
      break;
    }
  }
  if (valid !== typed) {
    typingInput.value = valid;
  }
  humanProgress = valid;
  // Send update to server
  fetch('/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ typed: valid })
  })
    .then(res => res.json())
    .then(data => {
      players = data.players;
      renderPlayers();
      updateStats();
      checkGameOver();
    });
}

function pollUpdate() {
  if (!gameActive) return;
  // Send current progress to get AI updates
  fetch('/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ typed: humanProgress })
  })
    .then(res => res.json())
    .then(data => {
      players = data.players;
      renderPlayers();
      updateStats();
      checkGameOver();
    });
}

function renderPlayers() {
  playersProgressDiv.innerHTML = '';
  players.forEach(p => {
    const div = document.createElement('div');
    div.className = 'player-row';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'player-name';
    nameSpan.textContent = p.name;
    const barContainer = document.createElement('div');
    barContainer.className = 'progress-bar-container';
    const bar = document.createElement('div');
    bar.className = 'progress-bar';
    const percent = phrase.length > 0 ? (p.progress.length / phrase.length) * 100 : 0;
    bar.style.width = percent + '%';
    barContainer.appendChild(bar);
    const infoSpan = document.createElement('span');
    infoSpan.className = 'player-info';
    infoSpan.textContent = `${p.progress.length}/${phrase.length} (${p.errors} err)`;
    div.appendChild(nameSpan);
    div.appendChild(barContainer);
    div.appendChild(infoSpan);
    if (p.done) {
      div.classList.add('done');
    }
    playersProgressDiv.appendChild(div);
  });
}

function updateStats() {
  const human = players.find(p => p.name === 'You');
  if (human) {
    wpmDisplay.textContent = `WPM: ${human.wpm}`;
    const accuracy = human.progress.length > 0 ?
      Math.round((human.progress.length / (human.progress.length + human.errors)) * 100) : 100;
    accuracyDisplay.textContent = `Accuracy: ${accuracy}%`;
  }
}

function checkGameOver() {
  const anyDone = players.some(p => p.done);
  if (!anyDone) return;
  // Game over when human finishes or all AI finish? We'll end when all players done or human done.
  // For simplicity, end when human finishes OR all AI finish.
  const human = players.find(p => p.name === 'You');
  const allAiDone = players.filter(p => p.name !== 'You').every(p => p.done);
  if ((human && human.done) || allAiDone) {
    endGame();
  }
}

function endGame() {
  gameActive = false;
  if (intervalId) clearInterval(intervalId);
  typingInput.disabled = true;
  overlay.classList.remove('hidden');
  const human = players.find(p => p.name === 'You');
  if (human) {
    finalWpm.textContent = human.wpm;
    const accuracy = human.progress.length > 0 ?
      Math.round((human.progress.length / (human.progress.length + human.errors)) * 100) : 100;
    finalAccuracy.textContent = accuracy + '%';
  }
  // Show leaderboard
  fetchLeaderboard();
}

function fetchLeaderboard() {
  fetch('/leaderboard')
    .then(res => res.json())
    .then(scores => {
      leaderboardDiv.innerHTML = '<h3>Leaderboard</h3>';
      const ol = document.createElement('ol');
      scores.forEach(s => {
        const li = document.createElement('li');
        li.textContent = `${s.initials} - ${s.wpm} WPM (${s.accuracy}%)`;
        ol.appendChild(li);
      });
      leaderboardDiv.appendChild(ol);
    });
}

function submitScore() {
  const initials = initialsInput.value.trim().toUpperCase() || 'AAA';
  fetch('/gameover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initials: initials })
  })
    .then(res => res.json())
    .then(data => {
      submitScoreBtn.classList.add('hidden');
      initialsInput.disabled = true;
      playAgainBtn.classList.remove('hidden');
      fetchLeaderboard();
    });
}

function resetToTitle() {
  overlay.classList.add('hidden');
  gameScreen.classList.add('hidden');
  titleScreen.classList.remove('hidden');
  submitScoreBtn.classList.remove('hidden');
  initialsInput.disabled = false;
  initialsInput.value = '';
  playAgainBtn.classList.add('hidden');
  leaderboardDiv.innerHTML = '';
  gameState = null;
}
