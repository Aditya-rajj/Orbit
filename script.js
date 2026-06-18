/* ═══════════════════════════════════════════════════════════════
   ORBIT v2 — script.js  PART 1 / 2
   Image Compression · Dynamic Post · Share · Nav Indicator ·
   Voice Preview · Reactions · Auth · Feed · Stories · Comments
═══════════════════════════════════════════════════════════════ */
'use strict';

const VERIFIED = ['_aditya_199'];

/* ─── STORAGE ─────────────────────────────────────────────── */
const DB = {
  _g : k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  _s : (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch (e) {
      if (e.name === 'QuotaExceededError') { DB._cleanup(); try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }
      return false;
    }
  },
  _d : k => localStorage.removeItem(k),
  _cleanup : () => {
    try { const s = (DB._g('lb_stories') || []).filter(x => (Date.now() - x.timestamp) < 43200000); localStorage.setItem('lb_stories', JSON.stringify(s)); } catch {}
    try { const p = (DB._g('lb_posts') || []).slice(0, 30); localStorage.setItem('lb_posts', JSON.stringify(p)); } catch {}
  },
  users    : () => DB._g('lb_users')   || {},
  posts    : () => DB._g('lb_posts')   || [],
  stories  : () => DB._g('lb_stories') || [],
  msgs     : () => DB._g('lb_msgs')    || {},
  session  : () => DB._g('lb_session'),
  settings : u  => (DB._g('lb_settings') || {})[u] || { darkMode: true, sound: true },
  notifs   : u  => (DB._g('lb_notifs')   || {})[u] || [],
  blocked  : u  => (DB._g('lb_blocked')  || {})[u] || [],
  lastSeen : u  => DB._g(`lb_seen_${u}`) || 0,
  saveUsers   : v => DB._s('lb_users',   v),
  savePosts   : v => DB._s('lb_posts',   v),
  saveStories : v => DB._s('lb_stories', v),
  saveMsgs    : v => DB._s('lb_msgs',    v),
  touchSeen   : u => DB._s(`lb_seen_${u}`, Date.now()),
  saveSettings : (u, v) => { const a = DB._g('lb_settings') || {}; a[u] = v; DB._s('lb_settings', a); },
  pushNotif    : (toUser, data) => {
    const a = DB._g('lb_notifs') || {};
    if (!a[toUser]) a[toUser] = [];
    a[toUser].unshift({ ...data, id: uid(), ts: Date.now(), read: false });
    if (a[toUser].length > 60) a[toUser] = a[toUser].slice(0, 60);
    DB._s('lb_notifs', a);
  },
  blockUser   : (me, t) => { const a = DB._g('lb_blocked') || {}; a[me] = a[me] || []; if (!a[me].includes(t)) a[me].push(t); DB._s('lb_blocked', a); },
  unblockUser : (me, t) => { const a = DB._g('lb_blocked') || {}; if (a[me]) a[me] = a[me].filter(u => u !== t); DB._s('lb_blocked', a); },
  isBlocked   : (me, t) => (DB.blocked(me) || []).includes(t),
};

/* ─── IMAGE PIPELINE ──────────────────────────────────────── */
/* Converts any format → JPEG and compresses losslessly */
const processImage = (b64, maxW = 1080, q = 0.82) =>
  new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      let w = img.width, h = img.height;
      if (w > maxW) { h = Math.round(h * maxW / w); w = maxW; }
      if (h > maxW) { w = Math.round(w * maxW / h); h = maxW; }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      /* Fill white background so PNGs with transparency compress well */
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(c.toDataURL('image/jpeg', q));
    };
    img.onerror = () => resolve(b64);
    img.src = b64;
  });

const processAvatar   = b => processImage(b, 400,  0.80);
const processPost     = b => processImage(b, 1080, 0.82);
const processStory    = b => processImage(b, 720,  0.72);
const processMsgPhoto = b => processImage(b, 600,  0.70);

/* ─── STATE ───────────────────────────────────────────────── */
const ST = {
  cu: null, pageHistory: [], currentPage: 'page-auth',
  viewingProfile: null, viewingPost: null, chatPartner: null,
  feedTab: 'all',
  su_un: '', su_pw: '', su_av: '', su_email: '', su_phone: '',
  cp_img: null, cp_mood: '💕 Loving', cp_loc: '',
  sv_queue: [], sv_idx: 0, sv_timer: null,
  discTab: 'popular', pollInterval: null, _partnerTyping: false,
  /* share */
  sharePostId: null, shareSelected: new Set(),
  /* voice preview */
  _voiceBlob: null, _voiceDur: 0, _previewAudio: null,
};

/* ─── UTILS ───────────────────────────────────────────────── */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const ago = ts => {
  const d = Date.now() - ts, s = d/1e3, m = s/60, h = m/60, dy = h/24;
  if (s < 5)  return 'just now';
  if (s < 60) return `${Math.floor(s)}s`;
  if (m < 60) return `${Math.floor(m)}m`;
  if (h < 24) return `${Math.floor(h)}h`;
  if (dy < 7) return `${Math.floor(dy)}d`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const esc = s => { const d = document.createElement('div'); d.textContent = s || ''; return d.innerHTML; };
const $ = id  => document.getElementById(id);
const _ = sel => document.querySelector(sel);
const __ = sel => [...document.querySelectorAll(sel)];
const avSrc = username => {
  const u = DB.users()[username];
  if (u?.avatar) return u.avatar;
  const colors = ['7c5cfc', 'a18bff', 'ff6b35', '5a3de8', '38bdf8', 'ff4757'];
  const idx = (username || 'U').charCodeAt(0) % colors.length;
  return `https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(username||'U')}&backgroundColor=${colors[idx]}&textColor=ffffff`;
};
const isVerified = u => VERIFIED.includes(u);
const verifiedSVG = () =>
  `<span class="verified-badge"><svg viewBox="0 0 24 24" width="15" height="15" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L14.5 4.5L18 3.5L18.5 7L22 8.5L20.5 12L22 15.5L18.5 17L18 20.5L14.5 19.5L12 22L9.5 19.5L6 20.5L5.5 17L2 15.5L3.5 12L2 8.5L5.5 7L6 3.5L9.5 4.5Z" fill="#0095F6"/><path d="M8.5 12.4L10.8 14.7L15.5 9.5" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg></span>`;
const validEmail = e => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
const validPhone = p => /^[\+\d\s\-\(\)]{7,15}$/.test(p.trim());

/* ─── TOAST ───────────────────────────────────────────────── */
let _tt;
const toastMsg = (msg, type = 'ok') => {
  const t = $('toast'), ic = $('toast-icon'), m = $('toast-msg');
  if (!t) return;
  clearTimeout(_tt);
  t.className = `toast show${type === 'err' ? ' error' : ''}`;
  ic.className = type === 'err' ? 'fa-solid fa-circle-xmark' : 'fa-solid fa-circle-check';
  m.textContent = msg;
  _tt = setTimeout(() => t.className = 'toast hidden', 3200);
};

/* ─── NAVIGATION ──────────────────────────────────────────── */
const MAIN = ['page-home', 'page-search', 'page-notifications', 'page-profile'];
const goTo = (pageId, addHist = true) => {
  const prev = _('.page.active');
  if (prev && addHist && prev.id !== pageId) ST.pageHistory.push(prev.id);
  __('.page').forEach(p => p.classList.remove('active'));
  const tgt = $(pageId); if (tgt) tgt.classList.add('active');
  ST.currentPage = pageId;
  const isMain = MAIN.includes(pageId);
  $('bottom-nav').classList.toggle('hidden', !isMain);
  if (isMain) _syncNav(pageId);
  _onEnter(pageId);
  DB.touchSeen(ST.cu || '');
};
const goBack = () => { if (ST.pageHistory.length) goTo(ST.pageHistory.pop(), false); else goTo('page-home', false); };
const navTo  = pageId => { ST.pageHistory = []; goTo(pageId, false); };

const _syncNav = pageId => {
  __('.bnav-btn').forEach(b => b.classList.remove('active'));
  const map = { 'page-home':'bnav-home','page-search':'bnav-search','page-notifications':'bnav-notif','page-profile':'bnav-profile' };
  const activeId = map[pageId];
  if (activeId) {
    $(activeId)?.classList.add('active');
    _animateNavIndicator(activeId);
  }
};

const _animateNavIndicator = activeId => {
  const nav = $('bottom-nav');
  const btn = $(activeId);
  const ind = $('bnav-indicator');
  if (!nav || !btn || !ind) return;
  const nb = nav.getBoundingClientRect();
  const bb = btn.getBoundingClientRect();
  ind.style.left  = (bb.left - nb.left) + 'px';
  ind.style.width = bb.width + 'px';
};

const _onEnter = pageId => {
  if (pageId === 'page-home')          refreshFeed();
  if (pageId === 'page-profile')       refreshOwnProfile();
  if (pageId === 'page-notifications') LB.refreshNotifications?.();
  if (pageId === 'page-search')        LB.refreshDiscover?.();
  if (pageId === 'page-edit-profile')  LB.populateEditForm?.();
  if (pageId === 'page-messages')      LB.refreshDMList?.();
};

/* ─── MODALS ──────────────────────────────────────────────── */
const openModal  = id => { const m = $(id); if (!m) return; m.classList.remove('hidden'); requestAnimationFrame(() => m.classList.add('visible')); };
const closeModal = id => { const m = $(id); if (!m) return; m.classList.remove('visible'); setTimeout(() => m.classList.add('hidden'), 200); };
const showConfirm = (title, msg, icon, cb) => {
  $('confirm-title').textContent = title;
  $('confirm-msg').textContent   = msg;
  const ic = $('confirm-icon'); if (ic) ic.className = `fa-solid ${icon}`;
  $('confirm-ok').onclick = () => { closeModal('modal-confirm'); cb(); };
  openModal('modal-confirm');
};

/* ─── THEME ───────────────────────────────────────────────── */
const applyTheme = dark => { document.body.classList.toggle('light', !dark); const t = $('tog-dark'); if (t) t.checked = dark; };
const toggleDark  = v => { if (!ST.cu) return; const s = DB.settings(ST.cu); s.darkMode = v; DB.saveSettings(ST.cu, s); applyTheme(v); };
const toggleSound = v => { if (!ST.cu) return; const s = DB.settings(ST.cu); s.sound = v;    DB.saveSettings(ST.cu, s); };

/* ─── STAR FIELD ──────────────────────────────────────────── */
const _buildStars = () => {
  const c = $('star-field'); if (!c) return;
  c.innerHTML = '';
  for (let i = 0; i < 65; i++) {
    const s = document.createElement('div');
    const sz = Math.random() * 2.5 + 0.5;
    s.style.cssText = `position:absolute;width:${sz}px;height:${sz}px;border-radius:50%;background:#fff;opacity:${Math.random()*.6+.1};top:${Math.random()*100}%;left:${Math.random()*100}%;animation:starTwinkle ${2+Math.random()*4}s ease-in-out infinite alternate;animation-delay:${Math.random()*3}s`;
    c.appendChild(s);
  }
  if (!$('_star-kf')) {
    const st = document.createElement('style');
    st.id = '_star-kf';
    st.textContent = '@keyframes starTwinkle{from{opacity:.1}to{opacity:.85}}';
    document.head.appendChild(st);
  }
};

/* ─── AUTH ────────────────────────────────────────────────── */
const authTab = tab => {
  __('.atab').forEach(t => t.classList.remove('active'));
  __('.aform').forEach(f => f.classList.remove('active'));
  const m = { login:'login','signup-1':'signup','signup-2':'signup' };
  $(`atab-${m[tab]}`)?.classList.add('active');
  $(`aform-${tab}`)?.classList.add('active');
  __('.ferr').forEach(e => e.classList.add('hidden'));
};
const toggleEye = (id, btn) => { const inp = $(id), ic = btn.querySelector('i'); inp.type = inp.type === 'password' ? 'text' : 'password'; ic.className = inp.type === 'password' ? 'fa-solid fa-eye' : 'fa-solid fa-eye-slash'; };
const liveCheckUN = (inp, iid, hid, isEdit = false) => {
  inp.value = inp.value.toLowerCase().replace(/[^a-z0-9_.]/g, '');
  const val = inp.value.trim(), ic = $(iid), hi = $(hid);
  if (!ic || !hi) return;
  if (!val) { ic.textContent = ''; ic.className = 'fcheck'; hi.textContent = ''; hi.className = 'fhint-msg'; return; }
  if (val.length < 3)              { _unUI(ic, hi, false, 'Min 3 characters'); return; }
  if (!/^[a-z0-9_.]+$/.test(val)) { _unUI(ic, hi, false, 'Letters, numbers, _ and . only'); return; }
  const taken = DB.users()[val] && (!isEdit || val !== ST.cu);
  _unUI(ic, hi, !taken, taken ? 'Username taken' : isEdit && val === ST.cu ? 'Current username' : 'Available ✓');
};
const _unUI = (ic, hi, ok, msg) => {
  ic.className = `fcheck ${ok?'ok':'fail'}`; ic.textContent = ok ? '✓' : '✕';
  hi.className = `fhint-msg ${ok?'ok':'fail'}`; hi.textContent = msg;
};
const _ferr = (el, msg) => { if (!el) return; el.textContent = msg; el.classList.remove('hidden'); };

const login = () => {
  const raw = ($('li-user')?.value || '').trim().toLowerCase();
  const pw  = $('li-pass')?.value  || '';
  const err = $('li-err');
  if (!raw || !pw) { _ferr(err, 'Please fill in all fields.'); return; }
  const users = DB.users();
  let username = null;
  if (users[raw]) { username = raw; }
  else { const byEmail = Object.values(users).find(u => (u.email||'').toLowerCase() === raw); if (byEmail) username = byEmail.username; }
  if (!username)                         { _ferr(err, 'Username or email not found.'); return; }
  if (users[username].password !== pw)   { _ferr(err, 'Incorrect password.'); return; }
  err?.classList.add('hidden');
  DB._s('lb_session', { username });
  _startSession(username);
};

const openForgotPassword = () => {
  const inp = $('forgot-user-input'); if (inp) inp.value = '';
  const res = $('forgot-result'); if (res) { res.textContent = ''; res.className = 'forgot-result hidden'; }
  openModal('modal-forgot');
};
const recoverPassword = () => {
  const username = ($('forgot-user-input')?.value || '').trim().toLowerCase();
  const res = $('forgot-result');
  if (!username) { if (res) { res.textContent = 'Please enter your username.'; res.className = 'forgot-result error'; res.classList.remove('hidden'); } return; }
  const users = DB.users();
  if (!users[username]) { if (res) { res.textContent = 'Username not found.'; res.className = 'forgot-result error'; res.classList.remove('hidden'); } return; }
  const u = users[username];
  const hint = u.email ? `Recovery info sent to ${u.email.replace(/(.{3}).+(@.+)/, '$1***$2')}` : 'Contact support to recover your account.';
  if (res) { res.textContent = hint; res.className = 'forgot-result success'; res.classList.remove('hidden'); }
};

const signupStep1 = () => {
  const un    = ($('su1-user')?.value  || '').trim().toLowerCase();
  const email = ($('su1-email')?.value || '').trim().toLowerCase();
  const phone = ($('su1-phone')?.value || '').trim();
  const pw    = $('su1-pass')?.value   || '';
  const pw2   = $('su1-pass2')?.value  || '';
  const err   = $('su1-err');
  if (!un || !email || !phone || !pw) { _ferr(err, 'All fields are required.'); return; }
  if (un.length < 3)                  { _ferr(err, 'Username: min 3 characters.'); return; }
  if (!/^[a-z0-9_.]+$/.test(un))     { _ferr(err, 'Username: letters, numbers, _ and . only.'); return; }
  if (!validEmail(email))             { _ferr(err, 'Please enter a valid email address.'); return; }
  if (!validPhone(phone))             { _ferr(err, 'Please enter a valid phone number.'); return; }
  if (pw.length < 6)                  { _ferr(err, 'Password: min 6 characters.'); return; }
  if (pw !== pw2)                     { _ferr(err, 'Passwords do not match.'); return; }
  if (DB.users()[un])                 { _ferr(err, 'Username already taken.'); return; }
  if (Object.values(DB.users()).some(u => (u.email||'').toLowerCase() === email)) { _ferr(err, 'Email already in use.'); return; }
  err?.classList.add('hidden');
  ST.su_un = un; ST.su_pw = pw; ST.su_av = ''; ST.su_email = email; ST.su_phone = phone;
  const img = $('su2-av-img'); if (img) { img.src = ''; img.classList.add('hidden'); }
  $('su2-av-ph') && ($('su2-av-ph').style.display = '');
  if ($('su2-name')) $('su2-name').value = '';
  if ($('su2-bio'))  $('su2-bio').value  = '';
  authTab('signup-2');
};

const su2Preview = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    const compressed = await processAvatar(ev.target.result);
    ST.su_av = compressed;
    const img = $('su2-av-img');
    img.src = compressed; img.classList.remove('hidden');
    $('su2-av-ph').style.display = 'none';
  };
  reader.readAsDataURL(file);
};

const signupStep2 = () => {
  const name = ($('su2-name')?.value || '').trim();
  const bio  = ($('su2-bio')?.value  || '').trim();
  const err  = $('su2-err');
  if (!name) { _ferr(err, 'Please enter your display name.'); return; }
  err?.classList.add('hidden');
  const users = DB.users();
  users[ST.su_un] = { username: ST.su_un, name, password: ST.su_pw, bio, email: ST.su_email, phone: ST.su_phone, avatar: ST.su_av, friends: [], friendRequests: [], sentRequests: [], savedPosts: [], createdAt: Date.now() };
  DB.saveUsers(users);
  DB._s('lb_session', { username: ST.su_un });
  _startSession(ST.su_un);
};

const logout = () => {
  ST.cu = null; ST.pageHistory = [];
  clearInterval(ST.pollInterval); DB._d('lb_session');
  __('.page').forEach(p => p.classList.remove('active'));
  $('page-auth').classList.add('active'); $('bottom-nav').classList.add('hidden'); ST.currentPage = 'page-auth';
  ['li-user','li-pass','su1-user','su1-email','su1-phone','su1-pass','su1-pass2','su2-name','su2-bio'].forEach(id => { const e = $(id); if (e) e.value = ''; });
  __('.ferr').forEach(e => e.classList.add('hidden'));
  closeModal('modal-settings'); authTab('login');
};
const confirmLogout = () => { closeModal('modal-settings'); showConfirm('Log Out', 'Are you sure?', 'fa-right-from-bracket', logout); };

const _startSession = username => {
  ST.cu = username;
  const s = DB.settings(username);
  applyTheme(s.darkMode !== false);
  const ts = $('tog-sound'); if (ts) ts.checked = s.sound !== false;
  DB.touchSeen(username); _updateNavAv(); _pruneStories();
  goTo('page-home', false); ST.pageHistory = [];
  refreshFeed(); _updateBadges();
  clearInterval(ST.pollInterval);
  ST.pollInterval = setInterval(() => { _updateBadges(); DB.touchSeen(ST.cu || ''); }, 8000);
  /* Trigger nav indicator after layout */
  setTimeout(() => _animateNavIndicator('bnav-home'), 80);
};

const _updateBadges = () => {
  if (!ST.cu) return;
  const n = DB.notifs(ST.cu).filter(x => !x.read).length;
  const b = $('notif-badge'); if (b) { b.textContent = n; b.classList.toggle('hidden', !n); }
  const d = $('nav-notif-dot'); if (d) d.classList.toggle('hidden', !n);
};
const _updateNavAv = () => { const img = $('nav-av'); if (img) img.src = avSrc(ST.cu); };

/* ═══════════════════════════════════════════════════════════════
   FEED
═══════════════════════════════════════════════════════════════ */
const setFeedTab = (btn, tab) => {
  __('.feed-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active'); ST.feedTab = tab; refreshFeed();
};

const refreshFeed = () => {
  if (!ST.cu) return;
  const users = DB.users(), user = users[ST.cu]; if (!user) return;

  /* Ensure scroll container */
  let scroller = $('home-scroll');
  if (!scroller) {
    const page = $('page-home'); if (!page) return;
    scroller = document.createElement('div'); scroller.id = 'home-scroll'; scroller.className = 'full-scroll';
    while (page.firstChild) scroller.appendChild(page.firstChild);
    page.appendChild(scroller);
  }

  let storiesRow = $('stories-row');
  if (!storiesRow) {
    storiesRow = document.createElement('div'); storiesRow.id = 'stories-row'; storiesRow.className = 'stories-row';
    const feedTabs = scroller.querySelector('.feed-tabs');
    if (feedTabs) feedTabs.after(storiesRow);
    else { const tb = scroller.querySelector('.topbar'); if (tb) tb.after(storiesRow); else scroller.prepend(storiesRow); }
  }
  _buildStoriesRow(user);

  let feedEl = $('home-feed');
  if (!feedEl) {
    feedEl = document.createElement('div'); feedEl.id = 'home-feed'; scroller.appendChild(feedEl);
    const emptyEl = document.createElement('div'); emptyEl.id = 'feed-empty'; emptyEl.className = 'empty-box hidden';
    emptyEl.innerHTML = '<div class="empty-planet"><i class="fa-solid fa-circle-dot"></i></div><h3>Your orbit is empty</h3><p>Add friends to fill your feed</p><button class="btn-primary btn-sm" onclick="LB.navTo(\'page-search\')">Explore</button>';
    feedEl.appendChild(emptyEl);
  }

  const emptyEl = $('feed-empty');
  const blocked = DB.blocked(ST.cu), fset = new Set(user.friends || []);
  let posts = DB.posts().filter(p => !blocked.includes(p.author));
  posts = (ST.feedTab === 'friends')
    ? posts.filter(p => p.author === ST.cu || fset.has(p.author))
    : posts.filter(p => p.author === ST.cu || fset.has(p.author));
  posts = posts.sort((a, b) => b.timestamp - a.timestamp);

  feedEl.querySelectorAll('.feed-card').forEach(c => c.remove());
  if (!posts.length) { emptyEl?.classList.remove('hidden'); return; }
  emptyEl?.classList.add('hidden');
  posts.forEach(p => feedEl.appendChild(_buildCard(p)));
};

const _buildStoriesRow = user => {
  const row = $('stories-row'); if (!row) return; row.innerHTML = '';
  const now = Date.now();
  const myStory = DB.stories().find(s => s.author === ST.cu && (now - s.timestamp) < 86400000);
  const addItem = document.createElement('div'); addItem.className = 'story-item';
  if (myStory) {
    addItem.innerHTML = `<div class="story-ring"><div class="story-ring-inner"><img src="${avSrc(ST.cu)}" alt=""/></div></div><span class="story-label own">Your Story</span>`;
    addItem.onclick = () => openStoryViewer(ST.cu);
  } else {
    addItem.innerHTML = `<div class="story-ring add-ring"><div class="story-add-icon"><img src="${avSrc(ST.cu)}" style="width:52px;height:52px;border-radius:50%;object-fit:cover;" alt=""/><div class="story-add-plus"><i class="fa-solid fa-plus"></i></div></div></div><span class="story-label own">Your Story</span>`;
    addItem.onclick = () => openAddStory();
  }
  row.appendChild(addItem);
  const users = DB.users();
  (user.friends || []).forEach(f => {
    const fStory = DB.stories().find(s => s.author === f && (now - s.timestamp) < 86400000);
    if (!fStory || DB.isBlocked(ST.cu, f)) return;
    const fu = users[f]; if (!fu) return;
    const item = document.createElement('div'); item.className = 'story-item';
    item.innerHTML = `<div class="story-ring"><div class="story-ring-inner"><img src="${avSrc(f)}" alt=""/></div></div><span class="story-label">${esc(f)}</span>`;
    item.onclick = () => openStoryViewer(f); row.appendChild(item);
  });
};

const _hasActiveStory = u => DB.stories().some(s => s.author === u && (Date.now() - s.timestamp) < 86400000);

const _buildCard = post => {
  const users = DB.users(), author = users[post.author] || { username: post.author };
  const isLiked = (post.likes || []).includes(ST.cu);
  const isSaved = (users[ST.cu]?.savedPosts || []).includes(post.id);
  const lc = (post.likes || []).length, cc = (post.comments || []).length;
  const card = document.createElement('div'); card.className = 'feed-card'; card.dataset.postId = post.id;
  card.innerHTML = `
    <div class="fc-header">
      <div class="fc-user" onclick="LB.openUserProfile('${esc(post.author)}')">
        <div class="fc-av-ring${_hasActiveStory(post.author)?'':' no-story'}"><img src="${avSrc(post.author)}" alt=""/></div>
        <div class="fc-meta">
          <div class="fc-uname-row"><span class="fc-uname">${esc(author.username)}</span>${isVerified(post.author)?verifiedSVG():''}</div>
          <span class="fc-time">${ago(post.timestamp)}</span>
        </div>
      </div>
      <button class="icon-btn" onclick="LB.postMenu('${post.id}')"><i class="fa-solid fa-ellipsis"></i></button>
    </div>
    ${post.image ? `<div class="fc-img-wrap" ondblclick="LB.feedDblLike('${post.id}',this)">
      <img class="fc-img square" src="${post.image}" alt="" onclick="LB.openPostViewer('${post.id}')" loading="lazy"/>
      ${post.mood ? `<div class="fc-mood-pill">${esc(post.mood)}</div>` : ''}
    </div>` : ''}
    <div class="fc-actions">
      <div class="fc-left-acts">
        <button class="fc-act-btn${isLiked?' liked':''}" id="fc-like-${post.id}" onclick="LB.feedToggleLike('${post.id}',this)">
          <i class="fa-${isLiked?'solid':'regular'} fa-heart"></i>
        </button>
        <button class="fc-act-btn" onclick="LB.openPostViewer('${post.id}');LB.openComments()">
          <i class="fa-regular fa-comment"></i>
        </button>
        <button class="fc-act-btn" onclick="LB.openShareSheet('${post.id}')">
          <i class="fa-regular fa-paper-plane"></i>
        </button>
      </div>
      <button class="fc-act-btn${isSaved?' saved':''}" id="fc-save-${post.id}" onclick="LB.feedToggleSave('${post.id}',this)">
        <i class="fa-${isSaved?'solid':'regular'} fa-bookmark"></i>
      </button>
    </div>
    <div class="fc-footer">
      <p class="fc-likes" id="fc-lc-${post.id}">${lc} ${lc===1?'like':'likes'}</p>
      ${post.caption ? `<p class="fc-caption"><strong>${esc(author.username)}</strong> ${esc(post.caption)}</p>` : ''}
      ${post.mood    ? `<p class="fc-mood-tag">${esc(post.mood)}</p>` : ''}
      ${cc ? `<p class="fc-view-cmts" onclick="LB.openPostViewer('${post.id}');LB.openComments()">View all ${cc} comment${cc!==1?'s':''}</p>` : ''}
      <p class="fc-timestamp">${ago(post.timestamp)}</p>
    </div>`;
  return card;
};

const feedToggleLike = (postId, btn) => {
  const posts = DB.posts(), post = posts.find(p => p.id === postId); if (!post) return;
  post.likes = post.likes || [];
  const idx = post.likes.indexOf(ST.cu);
  if (idx === -1) { post.likes.push(ST.cu); btn.classList.add('liked'); btn.innerHTML = '<i class="fa-solid fa-heart"></i>'; if (post.author !== ST.cu) { DB.pushNotif(post.author, { type:'like', from:ST.cu, postId }); _updateBadges(); } }
  else { post.likes.splice(idx, 1); btn.classList.remove('liked'); btn.innerHTML = '<i class="fa-regular fa-heart"></i>'; }
  DB.savePosts(posts);
  const lc = post.likes.length, el = $(`fc-lc-${postId}`);
  if (el) el.textContent = `${lc} ${lc===1?'like':'likes'}`;
};

const feedToggleSave = (postId, btn) => {
  const users = DB.users(), user = users[ST.cu]; if (!user) return;
  user.savedPosts = user.savedPosts || [];
  const idx = user.savedPosts.indexOf(postId);
  if (idx === -1) { user.savedPosts.push(postId); btn.classList.add('saved'); btn.innerHTML = '<i class="fa-solid fa-bookmark"></i>'; toastMsg('Saved'); }
  else { user.savedPosts.splice(idx, 1); btn.classList.remove('saved'); btn.innerHTML = '<i class="fa-regular fa-bookmark"></i>'; }
  DB.saveUsers(users);
};

let _lastTap = 0;
const feedDblLike = (postId, wrap) => {
  const now = Date.now();
  if (now - _lastTap < 380) {
    const posts = DB.posts(), post = posts.find(p => p.id === postId); if (!post) return;
    post.likes = post.likes || [];
    if (!post.likes.includes(ST.cu)) {
      post.likes.push(ST.cu); DB.savePosts(posts);
      const h = document.createElement('div'); h.className = 'pv-heart-anim'; h.innerHTML = '<i class="fa-solid fa-heart"></i>';
      wrap.style.position = 'relative'; wrap.appendChild(h); setTimeout(() => h.remove(), 900);
      const fb = $(`fc-like-${postId}`); if (fb) { fb.classList.add('liked'); fb.innerHTML = '<i class="fa-solid fa-heart"></i>'; }
      const fl = $(`fc-lc-${postId}`); if (fl) { const lc = post.likes.length; fl.textContent = `${lc} ${lc===1?'like':'likes'}`; }
      if (post.author !== ST.cu) { DB.pushNotif(post.author, { type:'like', from:ST.cu, postId }); _updateBadges(); }
    }
  }
  _lastTap = now;
};

/* ─── SHARE SHEET ─────────────────────────────────────────── */
const openShareSheet = postId => {
  ST.sharePostId = postId; ST.shareSelected = new Set();
  const me = ST.cu, friends = (DB.users()[me]?.friends || []).filter(f => !DB.isBlocked(me, f));
  const list = $('share-friends-list'); if (!list) return;
  list.innerHTML = '';
  if (!friends.length) { list.innerHTML = '<p style="padding:20px;text-align:center;color:var(--t3);font-size:13px;font-weight:600;">No friends to share with yet</p>'; }
  else {
    const users = DB.users();
    friends.forEach(f => {
      const fu = users[f] || {}; const item = document.createElement('div'); item.className = 'share-friend-item';
      item.innerHTML = `<img class="share-friend-av" src="${avSrc(f)}" alt=""/><div class="share-friend-info"><div class="share-friend-name">${esc(fu.name||f)}</div><div class="share-friend-sub">@${esc(f)}</div></div><div class="share-check" id="sc-${f}"><i class="fa-solid fa-check" style="display:none"></i></div>`;
      item.onclick = () => _toggleShareSelect(f);
      list.appendChild(item);
    });
  }
  _updateShareCount();
  openModal('modal-share');
};

const _toggleShareSelect = f => {
  if (ST.shareSelected.has(f)) { ST.shareSelected.delete(f); const el = $(`sc-${f}`); if (el) { el.classList.remove('checked'); el.querySelector('i').style.display = 'none'; } }
  else { ST.shareSelected.add(f); const el = $(`sc-${f}`); if (el) { el.classList.add('checked'); el.querySelector('i').style.display = ''; } }
  _updateShareCount();
};

const _updateShareCount = () => {
  const n = ST.shareSelected.size;
  const sc = $('share-count'); if (sc) sc.textContent = n ? `${n} selected` : 'Select friends';
  const btn = $('share-send-btn'); if (btn) btn.disabled = n === 0;
};

const sendShare = () => {
  if (!ST.sharePostId || !ST.shareSelected.size) return;
  const post = DB.posts().find(p => p.id === ST.sharePostId);
  ST.shareSelected.forEach(f => {
    const all = DB.msgs(), tid = [ST.cu, f].sort().join('___');
    if (!all[tid]) all[tid] = [];
    all[tid].push({ id: uid(), sender: ST.cu, text: `Shared a post`, sharedPostId: ST.sharePostId, image: post?.image || '', ts: Date.now() });
    DB.saveMsgs(all);
  });
  closeModal('modal-share');
  toastMsg(`Sent to ${ST.shareSelected.size} friend${ST.shareSelected.size!==1?'s':''}`);
  ST.shareSelected = new Set(); ST.sharePostId = null;
};

/* ─── POST MENU ───────────────────────────────────────────── */
const _sheetBtn = (c, icon, label, cls, fn) => {
  const b = document.createElement('button'); b.className = `action-btn${cls?' '+cls:''}`;
  b.innerHTML = `<i class="fa-solid ${icon}"></i> ${esc(label)}`; b.onclick = fn; c.appendChild(b);
};

const postMenu = postId => {
  const post = DB.posts().find(p => p.id === postId); if (!post) return;
  const body = $('sheet-body'); body.innerHTML = '';
  if (post.author === ST.cu) _sheetBtn(body, 'fa-trash', 'Delete Post', 'danger', () => { closeModal('modal-sheet'); showConfirm('Delete Post', 'Delete this post permanently?', 'fa-trash', () => deletePost(postId)); });
  _sheetBtn(body, 'fa-paper-plane', 'Share', '', () => { closeModal('modal-sheet'); openShareSheet(postId); });
  if (post.author !== ST.cu) _sheetBtn(body, 'fa-flag', 'Report', 'danger', () => { closeModal('modal-sheet'); toastMsg('Reported. Thank you'); });
  openModal('modal-sheet');
};

const deletePost = postId => {
  DB.savePosts(DB.posts().filter(p => p.id !== postId)); toastMsg('Post deleted');
  closeModal('modal-post'); closeModal('modal-comments'); refreshFeed();
  if (ST.currentPage === 'page-profile') refreshOwnProfile();
  if (ST.currentPage === 'page-view-profile' && ST.viewingProfile) LB.openUserProfile?.(ST.viewingProfile);
};
const sharePost = () => { if (ST.viewingPost) openShareSheet(ST.viewingPost.id); else toastMsg('Link copied'); };

/* ═══════════════════════════════════════════════════════════════
   POST VIEWER — dynamic image sizing
═══════════════════════════════════════════════════════════════ */
const fitPostImage = img => {
  if (!img || !img.naturalWidth) return;
  const wrap = img.closest('.pv-img-wrap'); if (!wrap) return;
  const ratio = img.naturalHeight / img.naturalWidth;
  /* Portrait: max 80dvh; square/landscape: contain naturally */
  const maxH = ratio > 1.2 ? '75dvh' : ratio < 0.7 ? '50dvh' : '65dvh';
  img.style.maxHeight = maxH;
};

const openPostViewer = postId => {
  const post = DB.posts().find(p => p.id === postId); if (!post) return;
  ST.viewingPost = post;
  const isLiked = (post.likes || []).includes(ST.cu);
  const isSaved = (DB.users()[ST.cu]?.savedPosts || []).includes(post.id);

  $('pv-av').src            = avSrc(post.author);
  $('pv-uname').textContent  = post.author;
  $('pv-time').textContent   = ago(post.timestamp);
  $('pv-img').src            = post.image || '';

  const pvVer = $('pv-verified'); if (pvVer) pvVer.classList.toggle('hidden', !isVerified(post.author));
  const mt = $('pv-mood-tag'); if (post.mood) { mt.textContent = post.mood; mt.style.display = ''; } else mt.style.display = 'none';

  const lb = $('pv-like-btn'); lb.className = `pv-btn${isLiked?' liked':''}`; lb.innerHTML = `<i class="fa-${isLiked?'solid':'regular'} fa-heart"></i>`;
  const sb = $('pv-save-btn'); sb.className = `pv-btn${isSaved?' saved':''}`; sb.innerHTML = `<i class="fa-${isSaved?'solid':'regular'} fa-bookmark"></i>`;

  const lc = (post.likes || []).length;
  $('pv-likes-count').textContent = `${lc} ${lc===1?'like':'likes'}`;
  $('pv-caption').innerHTML = post.caption ? `<strong>${esc(post.author)}</strong> ${esc(post.caption)}` : '';
  $('pv-mood').textContent = post.mood || '';
  const locEl = $('pv-loc'); if (locEl) locEl.textContent = post.location ? `📍 ${post.location}` : '';
  const cc = (post.comments || []).length;
  const vcBtn = $('pv-view-cmts-btn');
  if (vcBtn) vcBtn.textContent = cc ? `View all ${cc} comment${cc!==1?'s':''}` : 'Be the first to comment';
  $('pv-heart-anim')?.classList.add('hidden');
  openModal('modal-post');
};

const openComments = () => {
  if (!ST.viewingPost) return;
  const post = DB.posts().find(p => p.id === ST.viewingPost.id);
  if (post) ST.viewingPost = post;
  _renderComments();
  const myAv = $('cmt-my-av'); if (myAv) myAv.src = avSrc(ST.cu);
  const inp = $('cmt-text-input'); if (inp) inp.value = '';
  openModal('modal-comments');
};

const _renderComments = () => {
  const list = $('comments-list'); if (!list) return; list.innerHTML = '';
  const post = ST.viewingPost; if (!post) return;
  const comments = post.comments || [];
  if (!comments.length) { list.innerHTML = `<div class="cmt-empty"><i class="fa-regular fa-comment"></i><p>No comments yet. Be the first!</p></div>`; return; }
  comments.forEach((c, idx) => {
    const liked = (c.likes || []).includes(ST.cu);
    const item = document.createElement('div'); item.className = 'cmt-item';
    item.innerHTML = `
      <img class="cmt-av" src="${avSrc(c.author)}" alt="" onclick="LB.closeModal('modal-comments');LB.closeModal('modal-post');LB.openUserProfile('${esc(c.author)}')"/>
      <div class="cmt-body">
        <div class="cmt-row">
          <p class="cmt-text"><strong>${esc(c.author)}</strong> ${esc(c.text)}</p>
          <button class="cmt-like-btn${liked?' liked':''}" onclick="LB.likeCmt('${post.id}',${idx},this)">
            <i class="fa-${liked?'solid':'regular'} fa-heart"></i>
            <span>${(c.likes||[]).length||''}</span>
          </button>
        </div>
        <div class="cmt-meta">
          <span class="cmt-time">${ago(c.ts)}</span>
          <button class="cmt-reply-btn" onclick="LB.replyToCmt('${esc(c.author)}')">Reply</button>
        </div>
      </div>`;
    list.appendChild(item);
  });
  setTimeout(() => list.scrollTop = list.scrollHeight, 30);
};

const submitComment = () => {
  if (!ST.viewingPost) return;
  const inp = $('cmt-text-input'), text = (inp?.value || '').trim(); if (!text) return;
  const posts = DB.posts(), post = posts.find(p => p.id === ST.viewingPost.id); if (!post) return;
  post.comments = post.comments || [];
  post.comments.push({ id: uid(), author: ST.cu, text, ts: Date.now(), likes: [] });
  DB.savePosts(posts); ST.viewingPost = post;
  if (inp) inp.value = ''; _renderComments();
  const vcBtn = $('pv-view-cmts-btn'); const cc = post.comments.length;
  if (vcBtn) vcBtn.textContent = `View all ${cc} comment${cc!==1?'s':''}`;
  const card = document.querySelector(`.feed-card[data-post-id="${post.id}"]`);
  if (card) { let vc = card.querySelector('.fc-view-cmts'); if (!vc) { vc = document.createElement('p'); vc.className = 'fc-view-cmts'; vc.onclick = () => { openPostViewer(post.id); openComments(); }; card.querySelector('.fc-footer')?.appendChild(vc); } vc.textContent = `View all ${cc} comment${cc!==1?'s':''}`; }
  if (post.author !== ST.cu) { DB.pushNotif(post.author, { type:'comment', from:ST.cu, postId:post.id, text }); _updateBadges(); }
};

const likeCmt = (postId, idx, btn) => {
  const posts = DB.posts(), post = posts.find(p => p.id === postId); if (!post) return;
  const cmt = post.comments?.[idx]; if (!cmt) return;
  cmt.likes = cmt.likes || [];
  const i = cmt.likes.indexOf(ST.cu), span = btn.querySelector('span');
  if (i === -1) { cmt.likes.push(ST.cu); btn.classList.add('liked'); btn.innerHTML = `<i class="fa-solid fa-heart"></i><span>${cmt.likes.length}</span>`; }
  else { cmt.likes.splice(i, 1); btn.classList.remove('liked'); btn.innerHTML = `<i class="fa-regular fa-heart"></i><span>${cmt.likes.length||''}</span>`; }
  DB.savePosts(posts);
};
const replyToCmt = username => { const inp = $('cmt-text-input'); if (inp) { inp.value = `@${username} `; inp.focus(); } };

const pvToggleLike = () => {
  if (!ST.viewingPost) return;
  const posts = DB.posts(), post = posts.find(p => p.id === ST.viewingPost.id); if (!post) return;
  post.likes = post.likes || [];
  const idx = post.likes.indexOf(ST.cu), btn = $('pv-like-btn');
  if (idx === -1) { post.likes.push(ST.cu); btn.className = 'pv-btn liked'; btn.innerHTML = '<i class="fa-solid fa-heart"></i>'; if (post.author !== ST.cu) { DB.pushNotif(post.author, { type:'like', from:ST.cu, postId:post.id }); _updateBadges(); } }
  else { post.likes.splice(idx, 1); btn.className = 'pv-btn'; btn.innerHTML = '<i class="fa-regular fa-heart"></i>'; }
  const lc = post.likes.length; $('pv-likes-count').textContent = `${lc} ${lc===1?'like':'likes'}`;
  DB.savePosts(posts); ST.viewingPost = post;
  const fb = $(`fc-like-${post.id}`); if (fb) { fb.className = `fc-act-btn${idx===-1?' liked':''}`; fb.innerHTML = `<i class="fa-${idx===-1?'solid':'regular'} fa-heart"></i>`; }
  const fl = $(`fc-lc-${post.id}`); if (fl) fl.textContent = `${lc} ${lc===1?'like':'likes'}`;
};
const pvDoubleLike = () => { const a = $('pv-heart-anim'); if (a) { a.classList.remove('hidden'); setTimeout(() => a.classList.add('hidden'), 900); } pvToggleLike(); };
const pvToggleSave = () => {
  if (!ST.viewingPost) return;
  const users = DB.users(), user = users[ST.cu]; if (!user) return;
  user.savedPosts = user.savedPosts || [];
  const idx = user.savedPosts.indexOf(ST.viewingPost.id), btn = $('pv-save-btn');
  if (idx === -1) { user.savedPosts.push(ST.viewingPost.id); btn.className = 'pv-btn saved'; btn.innerHTML = '<i class="fa-solid fa-bookmark"></i>'; toastMsg('Saved'); }
  else { user.savedPosts.splice(idx, 1); btn.className = 'pv-btn'; btn.innerHTML = '<i class="fa-regular fa-bookmark"></i>'; }
  DB.saveUsers(users);
};
const pvOpenAuthor = () => { if (ST.viewingPost) { closeModal('modal-post'); closeModal('modal-comments'); LB.openUserProfile?.(ST.viewingPost.author); } };
const postMoreMenu = () => { if (ST.viewingPost) postMenu(ST.viewingPost.id); };
const openLightbox = src => { $('lb-img').src = src; $('modal-lightbox').classList.remove('hidden'); };

/* ═══════════════════════════════════════════════════════════════
   CREATE POST
═══════════════════════════════════════════════════════════════ */
const openCreatePost = () => {
  ST.cp_img = null; ST.cp_mood = '💕 Loving'; ST.cp_loc = '';
  $('cp-file').value = '';
  $('cp-preview')?.classList.add('hidden'); $('cp-ph') && ($('cp-ph').style.display = '');
  $('cp-change')?.classList.add('hidden');
  $('cp-loc-label').textContent = 'Add Location';
  $('cp-uav').src = avSrc(ST.cu); $('cp-uname').textContent = ST.cu;
  const cap = $('cp-cap'); if (cap) cap.value = '';
  __('.mchip').forEach((c, i) => c.classList.toggle('active', i === 0));
  goTo('page-create-post');
};

const cpPreview = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    const compressed = await processPost(ev.target.result); ST.cp_img = compressed;
    const prev = $('cp-preview'); prev.src = compressed; prev.classList.remove('hidden');
    $('cp-ph').style.display = 'none'; $('cp-change')?.classList.remove('hidden');
  };
  reader.readAsDataURL(file);
};

const selectMood  = btn => { __('.mchip').forEach(c => c.classList.remove('active')); btn.classList.add('active'); ST.cp_mood = btn.dataset.mood; };
const pickLocation = () => { $('loc-input').value = ST.cp_loc || ''; openModal('modal-loc'); };
const setLoc       = v  => { $('loc-input').value = v; };
const confirmLoc   = () => { ST.cp_loc = $('loc-input').value.trim(); $('cp-loc-label').textContent = ST.cp_loc || 'Add Location'; closeModal('modal-loc'); };

const submitPost = () => {
  if (!ST.cp_img) { toastMsg('Please add a photo', 'err'); return; }
  const post = { id: uid(), author: ST.cu, image: ST.cp_img, caption: $('cp-cap')?.value.trim() || '', mood: ST.cp_mood, location: ST.cp_loc, likes: [], comments: [], timestamp: Date.now() };
  const posts = DB.posts(); posts.unshift(post);
  if (!DB.savePosts(posts)) { DB._cleanup(); DB.savePosts(posts); }
  toastMsg('Posted!'); goTo('page-home', false); ST.pageHistory = []; refreshFeed();
};

/* ═══════════════════════════════════════════════════════════════
   OWN PROFILE
═══════════════════════════════════════════════════════════════ */
const refreshOwnProfile = () => {
  const me = ST.cu; if (!me) return;
  const users = DB.users(), user = users[me]; if (!user) return;
  const s = (id, val) => { const el = $(id); if (el) el.textContent = val; };
  s('pp-hdr-username', user.username);
  const av = $('pp-avatar'); if (av) av.src = user.avatar || avSrc(me);
  s('pp-fullname', user.name || ''); s('pp-username-sub', `@${user.username}`); s('pp-bio-text', user.bio || '');
  const vb = $('pp-verified'); if (vb) vb.classList.toggle('hidden', !isVerified(me));
  const myPosts = DB.posts().filter(p => p.author === me);
  const totalLikes = myPosts.reduce((sum, p) => sum + (p.likes||[]).length, 0);
  s('pp-stat-posts',   myPosts.length);
  s('pp-stat-friends', (user.friends||[]).length);
  s('pp-stat-likes',   totalLikes >= 1000 ? (totalLikes/1000).toFixed(1)+'K' : totalLikes);
  const activeTab = _('.pptab.active');
  _loadPPTab((activeTab?.id || 'pptab-posts').replace('pptab-', ''));
  _updateNavAv();
};

const ppTab = (tab, btn) => { __('.pptab').forEach(b => b.classList.remove('active')); btn.classList.add('active'); _loadPPTab(tab); };

const _loadPPTab = tab => {
  const grid = $('pp-grid'), emptyEl = $('pp-grid-empty'); if (!grid) return;
  grid.querySelectorAll('.pg-item').forEach(e => e.remove());
  const me = ST.cu, users = DB.users();
  let posts = [];
  if (tab === 'posts')       posts = DB.posts().filter(p => p.author === me);
  else if (tab === 'saved')  { const sv = new Set(users[me]?.savedPosts||[]); posts = DB.posts().filter(p => sv.has(p.id)); }
  else if (tab === 'liked')  posts = DB.posts().filter(p => (p.likes||[]).includes(me));
  posts = posts.filter(p => p.image).sort((a, b) => b.timestamp - a.timestamp);
  if (!posts.length) { emptyEl?.classList.remove('hidden'); return; }
  emptyEl?.classList.add('hidden');
  posts.forEach(post => {
    const item = document.createElement('div'); item.className = 'pg-item';
    item.innerHTML = `<img src="${post.image}" alt="" loading="lazy"/><div class="pg-item-ov"><span><i class="fa-solid fa-heart"></i> ${(post.likes||[]).length}</span></div>`;
    item.onclick = () => openPostViewer(post.id); grid.appendChild(item);
  });
};

const updateAvatar = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    const compressed = await processAvatar(ev.target.result);
    const users = DB.users(); users[ST.cu].avatar = compressed; DB.saveUsers(users);
    toastMsg('Photo updated');
    ['pp-avatar','ep-avatar'].forEach(id => { const img = $(id); if (img) img.src = compressed; });
    _updateNavAv();
  };
  reader.readAsDataURL(file);
};

const showFriendsList = () => {
  const friends = DB.users()[ST.cu]?.friends || [], body = $('friends-list-body'); if (!body) return;
  body.innerHTML = '';
  if (!friends.length) { body.innerHTML = '<p style="padding:20px;text-align:center;color:var(--t3);font-size:13px;font-weight:600;">No friends yet</p>'; }
  else {
    const users = DB.users();
    friends.forEach(f => {
      const fu = users[f]; if (!fu) return;
      const item = document.createElement('div'); item.className = 'fl-item';
      item.innerHTML = `<img class="fl-av" src="${avSrc(f)}" alt=""/><div><div style="display:flex;align-items:center;gap:4px;"><p class="fl-name">${esc(fu.name)}</p>${isVerified(f)?verifiedSVG():''}</div><p class="fl-sub">@${esc(f)}</p></div>`;
      item.onclick = () => { closeModal('modal-friends'); LB.openUserProfile?.(f); }; body.appendChild(item);
    });
  }
  openModal('modal-friends');
};

/* ═══════════════════════════════════════════════════════════════
   STORIES
═══════════════════════════════════════════════════════════════ */
const _pruneStories = () => DB.saveStories(DB.stories().filter(s => (Date.now()-s.timestamp)<86400000));

const openAddStory = () => {
  $('story-file-inp').value = ''; const p = $('story-prev-img'); p.src = ''; p.classList.add('hidden'); delete p.dataset.compressed;
  $('story-pick-ph') && ($('story-pick-ph').style.display = ''); if ($('story-cap-inp')) $('story-cap-inp').value = '';
  openModal('modal-add-story');
};

const storyPreview = e => {
  const file = e.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = async ev => {
    const compressed = await processStory(ev.target.result);
    const img = $('story-prev-img'); img.src = compressed; img.classList.remove('hidden');
    img.dataset.compressed = compressed; $('story-pick-ph').style.display = 'none';
  };
  reader.readAsDataURL(file);
};

const submitStory = () => {
  const img = $('story-prev-img');
  if (!img.src || img.classList.contains('hidden')) { toastMsg('Please pick a photo', 'err'); return; }
  const src = img.dataset.compressed || img.src, caption = $('story-cap-inp')?.value?.trim() || '';
  const stories = DB.stories().filter(s => s.author !== ST.cu);
  stories.unshift({ id: uid(), author: ST.cu, image: src, caption, timestamp: Date.now() });
  if (!DB.saveStories(stories)) { toastMsg('Storage full', 'err'); return; }
  closeModal('modal-add-story'); toastMsg('Story posted!'); refreshFeed();
};

const openStoryViewer = username => {
  const now = Date.now(), queue = DB.stories().filter(s => s.author === username && (now-s.timestamp)<86400000);
  if (!queue.length) { toastMsg('No active story'); return; }
  ST.sv_queue = queue; ST.sv_idx = 0; $('modal-story').classList.remove('hidden'); _showStory(0);
};

const vpViewStoryBtn = () => { if (ST.viewingProfile) openStoryViewer(ST.viewingProfile); };

const _showStory = idx => {
  clearTimeout(ST.sv_timer); const queue = ST.sv_queue;
  if (idx >= queue.length) { closeStory(); return; }
  ST.sv_idx = idx; const s = queue[idx];
  $('sv-av').src = avSrc(s.author); $('sv-uname').textContent = s.author; $('sv-time').textContent = ago(s.timestamp);
  $('sv-img').src = s.image; $('sv-caption').textContent = s.caption || '';
  const delBtn = $('sv-delete-btn'); if (delBtn) delBtn.classList.toggle('hidden', s.author !== ST.cu);
  const bar = $('sv-prog-bar'); bar.innerHTML = '';
  queue.forEach((_, i) => { const seg = document.createElement('div'); seg.className = 'sv-seg'; const fill = document.createElement('div'); fill.className = 'sv-seg-fill'; if (i < idx) fill.style.width = '100%'; seg.appendChild(fill); bar.appendChild(seg); });
  const cf = bar.querySelectorAll('.sv-seg-fill')[idx];
  if (cf) { cf.style.transition = 'width 5000ms linear'; setTimeout(() => cf.style.width = '100%', 50); }
  ST.sv_timer = setTimeout(() => nextStory(), 5000);
};

const nextStory  = () => { if (ST.sv_idx < ST.sv_queue.length-1) _showStory(ST.sv_idx+1); else closeStory(); };
const prevStory  = () => { if (ST.sv_idx > 0) _showStory(ST.sv_idx-1); else closeStory(); };
const closeStory = () => { clearTimeout(ST.sv_timer); $('modal-story').classList.add('hidden'); ST.sv_queue = []; };
const deleteStory = () => {
  const current = ST.sv_queue[ST.sv_idx]; if (!current) return;
  showConfirm('Delete Story', 'Remove this story?', 'fa-trash', () => {
    DB.saveStories(DB.stories().filter(s => s.id !== current.id));
    toastMsg('Story deleted'); closeStory(); refreshFeed();
  });
};

/* ─── SETTINGS ────────────────────────────────────────────── */
const openSettings = () => {
  const me = ST.cu; if (!me) return;
  const user = DB.users()[me]||{}, s = DB.settings(me);
  $('settings-av').src = avSrc(me); $('settings-name').textContent = user.name||me; $('settings-uname').textContent = `@${me}`;
  $('tog-dark').checked = s.darkMode !== false; $('tog-sound').checked = s.sound !== false;
  openModal('modal-settings');
};

/* ─── SEED ────────────────────────────────────────────────── */
const _seedDemo = () => {
  if (Object.keys(DB.users()).length > 0) return;
  const palette = ['7c5cfc','a18bff','ff6b35','38bdf8'];
  const demo = [
    { username:'luna_rose',   name:'Luna Rose',  password:'luna123',   bio:'Living in the moment', email:'luna@orbit.app',   phone:'+1234567890' },
    { username:'marco_d',     name:'Marco Diaz', password:'marco123',  bio:'Photographer',          email:'marco@orbit.app',  phone:'+1234567891' },
    { username:'sophie_c',    name:'Sophie Chen',password:'sophie123', bio:'Art and love',           email:'sophie@orbit.app', phone:'+1234567892' },
    { username:'_aditya_199', name:'Aditya',     password:'aditya123', bio:'Building Orbit',         email:'aditya@orbit.app', phone:'+1234567893' },
  ];
  demo.forEach((u, i) => { u.avatar=`https://api.dicebear.com/9.x/initials/svg?seed=${encodeURIComponent(u.name)}&backgroundColor=${palette[i]}&textColor=ffffff`; u.friends=demo.filter(d=>d.username!==u.username).map(d=>d.username); u.friendRequests=[]; u.sentRequests=[]; u.savedPosts=[]; u.createdAt=Date.now(); });
  const obj = {}; demo.forEach(u => obj[u.username] = u); DB.saveUsers(obj);
  const imgs = ['https://images.unsplash.com/photo-1522673607200-164d1b6ce486?w=600&q=80','https://images.unsplash.com/photo-1518199266791-5375a83190b7?w=600&q=80','https://images.unsplash.com/photo-1469371670807-013ccf25f16a?w=600&q=80','https://images.unsplash.com/photo-1529333166437-7750a6dd5a70?w=600&q=80','https://images.unsplash.com/photo-1516589178581-6cd7833ae3b2?w=600&q=80','https://images.unsplash.com/photo-1555804760-e62f47578e1c?w=600&q=80'];
  const caps = [['Missing you','🥺 Missing You'],['Golden hour','🌙 Dreamy'],['Every moment','💕 Loving'],['Building Orbit','🚀 Excited'],['Counting down','🥺 Missing You'],['Life is beautiful','😊 Happy']];
  const authors = ['luna_rose','marco_d','sophie_c','_aditya_199','luna_rose','marco_d'];
  DB.savePosts(imgs.map((img,i) => ({ id:uid(), author:authors[i], image:img, caption:caps[i][0], mood:caps[i][1], location:'', likes:[demo[(i+1)%4].username], comments:[{id:uid(),author:demo[(i+2)%4].username,text:'Amazing shot!',ts:Date.now()-3600000*(i+1),likes:[]}], timestamp:Date.now()-86400000*(i*0.4) })));
};

/* ─── INIT ────────────────────────────────────────────────── */
const _init = () => {
  _buildStars(); _seedDemo(); _pruneStories();
  const sess = DB.session();
  if (sess?.username) { const u = DB.users(); if (u[sess.username]) { _startSession(sess.username); return; } DB._d('lb_session'); }
  $('page-auth').classList.add('active');
};

/* ─── EXPORT ──────────────────────────────────────────────── */
window.LB = {
  _DB:DB, _ST:ST, _uid:uid, _ago:ago, _esc:esc,
  _$:$, __:__, _avSrc:avSrc, _isVerified:isVerified, _verifiedSVG:verifiedSVG,
  _sheetBtn, _updateBadges, _updateNavAv, _loadPPTab, _hasActiveStory,
  processImage, processMsgPhoto,

  authTab, toggleEye, login, openForgotPassword, recoverPassword,
  signupStep1, su2Preview, signupStep2, logout, confirmLogout, liveCheckUN,

  goTo, goBack, navTo, openModal, closeModal, showConfirm,
  applyTheme, toggleDark, toggleSound, toastMsg,

  setFeedTab, refreshFeed, feedToggleLike, feedToggleSave, feedDblLike,
  postMenu, deletePost, sharePost, openShareSheet, sendShare,

  fitPostImage, openPostViewer, pvToggleLike, pvToggleSave, pvDoubleLike,
  openComments, submitComment, likeCmt, replyToCmt,
  pvOpenAuthor, postMoreMenu, openLightbox,

  openCreatePost, cpPreview, selectMood, pickLocation, setLoc, confirmLoc, submitPost,

  refreshOwnProfile, ppTab, showFriendsList, updateAvatar, openSettings,

  openAddStory, storyPreview, submitStory, openStoryViewer, vpViewStoryBtn,
  nextStory, prevStory, closeStory, deleteStory,
};

document.addEventListener('DOMContentLoaded', _init);
