// Paste your Discord application's Client ID here. It is public. NEVER put the Client Secret in this file.
const CLIENT_ID = '1585845166189576244';
const REDIRECT = location.origin + '/account.html';

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

function login() {
  if (CLIENT_ID === 'YOUR_CLIENT_ID') return alert('Add your Discord Client ID in account.js first.');
  const state = crypto.randomUUID();
  sessionStorage.setItem('state', state);
  location.href = 'https://discord.com/oauth2/authorize?' + new URLSearchParams(
    { client_id: CLIENT_ID, redirect_uri: REDIRECT, response_type: 'token', scope: 'identify', state });
}
function logout() { localStorage.removeItem('fuseUser'); localStorage.removeItem('fuseNotes'); location.reload(); }

function notify(title, text) {
  if (load('fusePrefs', {}).off) return;
  save('fuseNotes', [{ title, text, time: Date.now(), read: false }, ...load('fuseNotes', [])].slice(0, 20));
}

// Discord sends people back with a token after the # in the address
async function finishLogin() {
  const p = new URLSearchParams(location.hash.slice(1));
  if (!p.get('access_token')) return;
  history.replaceState(null, '', location.pathname);
  if (p.get('state') !== sessionStorage.getItem('state')) return;
  const res = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: 'Bearer ' + p.get('access_token') } });
  if (!res.ok) return alert('Discord login failed. Please try again.');
  const u = await res.json();
  save('fuseUser', { id: u.id, username: u.username, name: u.global_name || u.username, avatar: u.avatar,
    joined: load('fuseJoined', null) || new Date().toLocaleDateString('en-GB') });
  save('fuseJoined', load('fuseUser').joined);
  notify('Welcome to Fuse', 'You signed in with Discord.');
}
const avatarUrl = u => u.avatar ? `https://cdn.discordapp.com/avatars/${u.id}/${u.avatar}.png?size=128`
  : 'https://cdn.discordapp.com/embed/avatars/0.png';

function setupNav() {
  const btn = document.querySelector('nav a.btn'), user = load('fuseUser', null);
  if (!user) { btn.onclick = e => { e.preventDefault(); login(); }; return; }
  btn.className = 'me'; btn.href = 'account.html'; btn.textContent = '';
  const img = el('img'); img.src = avatarUrl(user); img.alt = 'Account settings'; btn.append(img);

  const bell = el('button', 'bell', '🔔'), badge = el('span'), panel = el('div', 'notes');
  bell.setAttribute('aria-label', 'Notifications'); bell.append(badge); panel.hidden = true;
  btn.before(bell); document.querySelector('nav').append(panel);
  bell.onclick = () => panel.hidden = !panel.hidden;

  const action = (label, fn) => { const b = el('button', '', label); b.onclick = () => { fn(); draw(); }; return b; };
  function draw() {
    const list = load('fuseNotes', []), unread = list.filter(n => !n.read).length;
    badge.textContent = unread || ''; badge.hidden = !unread;
    panel.textContent = ''; panel.append(el('h3', '', 'Notifications'));
    if (!list.length) panel.append(el('p', '', 'Nothing new.'));
    list.forEach((n, i) => {
      const card = el('div', 'note');
      card.append(action('✕', () => { list.splice(i, 1); save('fuseNotes', list); }),
        el('b', '', n.title), el('p', '', n.text), el('small', '', new Date(n.time).toLocaleString('en-GB')));
      panel.append(card);
    });
    const prefs = el('a', '', '⚙ Preferences'); prefs.href = 'account.html#prefs';
    prefs.onclick = () => panel.hidden = true;
    const foot = el('div', 'actions');
    foot.append(prefs, action('Mark all read', () => save('fuseNotes', list.map(n => ({ ...n, read: true })))),
      action('Clear all', () => save('fuseNotes', [])));
    panel.append(foot);
  }
  draw();
}

document.head.append(el('style', '', `
.bell{position:relative;padding:8px 10px}.bell span{position:absolute;top:-6px;right:-6px;background:#2f7bff;border-radius:20px;font-size:11px;padding:0 6px}
.me img{display:block;width:40px;height:40px;border-radius:50%}
.notes{display:block;position:absolute;top:100%;right:10px;width:min(380px,calc(100vw - 20px));max-height:70vh;overflow:auto;background:#0d1220;border:1px solid #2c4475;border-radius:16px;padding:16px;text-align:left}
nav .notes div{display:block}nav .notes .actions{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.note{border:1px solid #22304f;border-radius:10px;padding:12px;margin:10px 0}.note button{float:right;padding:4px 9px}
.note b{font-size:15px}.note p{color:#a9b6d0}.notes[hidden],.bell span[hidden]{display:none}`));

const ready = finishLogin().catch(() => alert('Could not reach Discord.')).then(setupNav);
