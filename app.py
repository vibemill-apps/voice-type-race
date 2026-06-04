import os
import sqlite3
import random
import time
from flask import Flask, render_template, session, jsonify, request

app = Flask(__name__)
app.secret_key = os.environ.get('SECRET_KEY', 'dev-secret-key-change-me')

# ---------- Database ----------
DB_PATH = 'scores.db'

def init_db():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute('''
        CREATE TABLE IF NOT EXISTS scores (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            initials TEXT NOT NULL,
            wpm REAL NOT NULL,
            accuracy REAL NOT NULL,
            timestamp DATETIME DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    conn.commit()
    conn.close()

init_db()

# ---------- Phrase bank ----------
PHRASES = [
    "Compete in a fast-paced typing race against real players",
    "The quick brown fox jumps over the lazy dog",
    "Typing fast is a skill that takes practice and patience",
    "Multiplayer typing games are fun and competitive",
    "Listen to the audio and type what you hear",
    "Race against your friends to see who is faster",
    "Accuracy matters more than speed in the long run",
    "Keep your eyes on the screen and fingers on the keys",
    "A journey of a thousand miles begins with a single step",
    "Practice makes perfect, so keep typing every day"
]

# ---------- AI configuration ----------
AI_NAMES = ["Bot Alice", "Bot Bob", "Bot Charlie"]
AI_SPEED_RANGE = (3, 7)  # characters per second
AI_ERROR_RATE = 0.1  # probability of a typo per character

# ---------- Helper functions ----------
def generate_game_state(phrase):
    """Create initial game state for a new round."""
    state = {
        'phrase': phrase,
        'start_time': time.time(),
        'human_progress': '',
        'human_errors': 0,
        'human_done': False,
        'ai_players': []
    }
    for name in AI_NAMES:
        speed = random.uniform(*AI_SPEED_RANGE)
        state['ai_players'].append({
            'name': name,
            'speed': speed,
            'error_rate': AI_ERROR_RATE,
            'progress': '',
            'errors': 0,
            'done': False
        })
    return state

def compute_ai_progress(ai, elapsed, phrase):
    """Update AI progress based on elapsed time."""
    if ai['done']:
        return
    expected_chars = int(elapsed * ai['speed'])
    current_len = len(ai['progress'])
    if expected_chars <= current_len:
        return
    # Generate new characters up to expected_chars, with possible errors
    for _ in range(expected_chars - current_len):
        if current_len >= len(phrase):
            ai['done'] = True
            break
        target = phrase[current_len]
        if random.random() < ai['error_rate']:
            # type a wrong character
            wrong_char = random.choice('abcdefghijklmnopqrstuvwxyz ')
            ai['progress'] += wrong_char
            ai['errors'] += 1
        else:
            ai['progress'] += target
            current_len += 1
            if current_len == len(phrase):
                ai['done'] = True
                break

def get_all_players_state(state):
    """Return list of player dicts for frontend."""
    phrase = state['phrase']
    elapsed = time.time() - state['start_time']
    players = []
    # Human
    human_done = state['human_progress'] == phrase
    if human_done:
        state['human_done'] = True
    players.append({
        'name': 'You',
        'progress': state['human_progress'],
        'errors': state['human_errors'],
        'done': human_done,
        'wpm': round((len(state['human_progress']) / 5) / (elapsed / 60), 1) if elapsed > 0 else 0
    })
    # AI
    for ai in state['ai_players']:
        compute_ai_progress(ai, elapsed, phrase)
        ai_done = ai['progress'] == phrase
        if ai_done:
            ai['done'] = True
        players.append({
            'name': ai['name'],
            'progress': ai['progress'],
            'errors': ai['errors'],
            'done': ai['done'],
            'wpm': round((len(ai['progress']) / 5) / (elapsed / 60), 1) if elapsed > 0 else 0
        })
    return players

# ---------- Routes ----------
@app.route('/')
def index():
    return render_template('index.html')

@app.route('/start', methods=['POST'])
def start():
    phrase = random.choice(PHRASES)
    state = generate_game_state(phrase)
    session['game'] = state
    return jsonify({
        'phrase': phrase,
        'players': get_all_players_state(state)
    })

@app.route('/update', methods=['POST'])
def update():
    data = request.get_json()
    typed = data.get('typed', '')
    state = session.get('game')
    if not state:
        return jsonify({'error': 'No game in progress'}), 400
    phrase = state['phrase']
    # Update human progress
    # Only allow correct characters; track errors
    human_progress = state['human_progress']
    human_errors = state['human_errors']
    # typed is the entire string the user has typed so far
    # We'll compare character by character
    # Client should only send valid progress, but we validate
    for i, ch in enumerate(typed):
        if i >= len(human_progress):
            # new character
            if i < len(phrase) and ch == phrase[i]:
                human_progress += ch
            else:
                human_errors += 1
    state['human_progress'] = human_progress
    state['human_errors'] = human_errors
    if human_progress == phrase:
        state['human_done'] = True
    session['game'] = state
    return jsonify({
        'players': get_all_players_state(state)
    })

@app.route('/gameover', methods=['POST'])
def gameover():
    data = request.get_json()
    initials = data.get('initials', 'AAA')[:3].upper()
    state = session.get('game')
    if not state:
        return jsonify({'error': 'No game'}), 400
    phrase = state['phrase']
    elapsed = time.time() - state['start_time']
    wpm = round((len(state['human_progress']) / 5) / (elapsed / 60), 1) if elapsed > 0 else 0
    accuracy = round((len(state['human_progress']) / (len(state['human_progress']) + state['human_errors'])) * 100, 1) if (len(state['human_progress']) + state['human_errors']) > 0 else 0
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute('INSERT INTO scores (initials, wpm, accuracy) VALUES (?, ?, ?)', (initials, wpm, accuracy))
    conn.commit()
    conn.close()
    session.pop('game', None)
    return jsonify({'success': True, 'wpm': wpm, 'accuracy': accuracy})

@app.route('/leaderboard')
def leaderboard():
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    c.execute('SELECT initials, wpm, accuracy FROM scores ORDER BY wpm DESC LIMIT 10')
    rows = c.fetchall()
    conn.close()
    scores = [{'initials': r[0], 'wpm': r[1], 'accuracy': r[2]} for r in rows]
    return jsonify(scores)

if __name__ == '__main__':
    app.run(debug=True, port=5000)
# hmm
