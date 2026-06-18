/* ═══════════════════════════════════════════════════════════════
   ORBIT v2 — script_part2.js  PART 2 / 2
   Reactions · Delete Msg · Voice Preview · Typing · Last Seen ·
   Discover · Search · Profiles · Friends · Block ·
   Notifications · Messages · DM Chat
   ⚠  Load AFTER script.js
═══════════════════════════════════════════════════════════════ */
'use strict';

/* ── Aliases ─────────────────────────────────────────────────── */
const _DB  = () => LB._DB;
const _ST  = () => LB._ST;
const $2   = id  => LB._$(id);
const __2  = sel => LB.__(sel);
const cu   = ()  => LB._ST.cu;
const uid2 = ()  => LB._uid();
const ago2 = ts  => LB._ago(ts);
const esc2 = s   => LB._esc(s);
const av2  = u   => LB._avSrc(u);
const ver2 = u   => LB._isVerified(u);
const vbg2 = ()  => LB._verifiedSVG();
const toast2  = (m,t) => LB.toastMsg(m,t);
const open2   = id    => LB.openModal(id);
const close2  = id    => LB.closeModal(id);
const conf2   = (t,m,i,cb) => LB.showConfirm(t,m,i,cb);
const sBtn    = (c,i,l,cls,fn) => LB._sheetBtn(c,i,l,cls,fn);
const badges  = ()    => LB._updateBadges();
const navAv   = ()    => LB._updateNavAv();

/* ═══════════════════════════════════════════════════════════════
   LAST SEEN / ACTIVE STATUS
═══════════════════════════════════════════════════════════════ */
const ACTIVE_MS = 3 * 60 * 1000;

const getStatusText = username => {
  const ts = _DB().lastSeen(username);
  if (!ts) return 'Last seen recently';
  const diff = Date.now() - ts;
  if (diff < ACTIVE_MS)   return 'Active now';
  if (diff < 3600000)     return `Last seen ${Math.floor(diff/60000)}m ago`;
  if (diff < 86400000)    return `Last seen ${Math.floor(diff/3600000)}h ago`;
  return `Last seen ${ago2(ts)}`;
};

const isActiveNow = username => {
  const ts = _DB().lastSeen(username);
  return !!(ts && (Date.now() - ts) < ACTIVE_MS);
};

const _updateStatusUI = () => {
  const cp = _ST().chatPartner; if (!cp) return;
  const statusEl = $2('chat-pstatus');
  const dotEl    = $2('chat-online-dot');
  const active   = isActiveNow(cp);
  if (dotEl) dotEl.classList.toggle('hidden', !active);
  if (!statusEl) return;
  if (_ST()._partnerTyping) {
    statusEl.textContent = 'typing…';
    statusEl.className   = 'chat-pstatus typing';
    return;
  }
  const txt = getStatusText(cp);
  statusEl.textContent = txt;
  statusEl.className   = txt === 'Active now' ? 'chat-pstatus online' : 'chat-pstatus offline';
};

/* ═══════════════════════════════════════════════════════════════
   TYPING INDICATOR
═══════════════════════════════════════════════════════════════ */
let _typingClearTimer   = null;
let _typingPollTimer    = null;
let _statusPollInterval = null;

const _typingKey   = (me, cp) => `lb_typ_${[me,cp].sort().join('_')}_${me}`;
const _typingKeyOf = (me, cp) => `lb_typ_${[me,cp].sort().join('_')}_${cp}`;

const onTyping = () => {
  const me = cu(), cp = _ST().chatPartner; if (!me || !cp) return;
  localStorage.setItem(_typingKey(me, cp), Date.now());
  clearTimeout(_typingClearTimer);
  _typingClearTimer = setTimeout(() => localStorage.removeItem(_typingKey(me, cp)), 3000);
};

const _pollTyping = () => {
  const me = cu(), cp = _ST().chatPartner; if (!me || !cp) return;
  const ts = parseInt(localStorage.getItem(_typingKeyOf(me, cp)) || '0');
  const isTyping = ts && (Date.now() - ts) < 3500;
  if (isTyping !== _ST()._partnerTyping) {
    _ST()._partnerTyping = isTyping;
    _updateTypingBubble(isTyping);
    _updateStatusUI();
  }
};

const _updateTypingBubble = show => {
  const wrap = $2('chat-msgs'); if (!wrap) return;
  const existing = wrap.querySelector('.typing-bubble');
  if (show && !existing) {
    const b = document.createElement('div');
    b.className = 'typing-bubble';
    b.innerHTML = '<div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>';
    wrap.appendChild(b);
    wrap.scrollTop = wrap.scrollHeight;
  } else if (!show && existing) {
    existing.remove();
  }
};

const _startTypingPoll = () => { clearInterval(_typingPollTimer); _typingPollTimer = setInterval(_pollTyping, 800); };
const _stopTypingPoll  = () => { clearInterval(_typingPollTimer); _ST()._partnerTyping = false; _updateTypingBubble(false); };

/* ═══════════════════════════════════════════════════════════════
   VOICE MESSAGES — record · preview · send · discard
═══════════════════════════════════════════════════════════════ */
let _mediaRecorder = null;
let _audioChunks   = [];
let _recStartTime  = 0;
let _recTimer      = null;
let _isRecording   = false;

const _getSupportedMime = () => {
  const types = ['audio/webm;codecs=opus','audio/webm','audio/ogg;codecs=opus','audio/mp4'];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || '';
};

const _resetRecUI = () => {
  const btn = $2('voice-rec-btn'); if (btn) btn.classList.remove('recording');
  const inp = $2('chat-text');     if (inp) inp.placeholder = 'Message…';
  clearInterval(_recTimer);
};

const startVoice = () => {
  if (_isRecording) return;
  if (!navigator.mediaDevices?.getUserMedia) { toast2('Microphone not supported','err'); return; }
  navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
      _audioChunks = [];
      _mediaRecorder = new MediaRecorder(stream, { mimeType: _getSupportedMime() });
      _mediaRecorder.ondataavailable = e => { if (e.data.size > 0) _audioChunks.push(e.data); };
      _mediaRecorder.onstop = () => {
        stream.getTracks().forEach(t => t.stop());
        const dur = Math.round((Date.now() - _recStartTime) / 1000);
        if (dur < 1) { _resetRecUI(); return; }
        const blob = new Blob(_audioChunks, { type: _getSupportedMime() });
        _ST()._voiceBlob = blob;
        _ST()._voiceDur  = dur;
        _resetRecUI();
        _showVoicePreview(blob, dur);
      };
      _mediaRecorder.start(100);
      _isRecording  = true;
      _recStartTime = Date.now();
      const btn = $2('voice-rec-btn'); if (btn) btn.classList.add('recording');
      let secs = 0;
      _recTimer = setInterval(() => {
        secs++;
        const inp = $2('chat-text'); if (inp) inp.placeholder = `Recording ${secs}s… release to send`;
        if (secs >= 60) stopVoice();
      }, 1000);
    })
    .catch(() => toast2('Microphone access denied','err'));
};

const stopVoice = () => {
  if (!_isRecording || !_mediaRecorder) return;
  _mediaRecorder.stop(); _isRecording = false; clearInterval(_recTimer);
};

/* Show preview bar with waveform */
const _showVoicePreview = (blob, dur) => {
  const bar  = $2('voice-preview-bar');
  const ibar = $2('chat-input-bar');
  const wave = $2('vp-preview-wave');
  const durEl= $2('vp-preview-dur');
  if (!bar || !ibar || !wave) return;

  /* Build fake waveform bars */
  wave.innerHTML = '';
  for (let i = 0; i < 28; i++) {
    const seg = document.createElement('div');
    seg.className = 'vp-preview-bar-seg';
    seg.style.height = (8 + Math.round(Math.sin(i * 0.7) * 8 + Math.random() * 6)) + 'px';
    wave.appendChild(seg);
  }

  if (durEl) durEl.textContent = `0:${dur.toString().padStart(2,'0')}`;
  ibar.classList.add('hidden');
  bar.classList.remove('hidden');
};

const discardVoice = () => {
  _ST()._voiceBlob = null; _ST()._voiceDur = 0;
  if (_ST()._previewAudio) { _ST()._previewAudio.pause(); _ST()._previewAudio = null; }
  const bar  = $2('voice-preview-bar');
  const ibar = $2('chat-input-bar');
  if (bar)  bar.classList.add('hidden');
  if (ibar) ibar.classList.remove('hidden');
  const playBtn = $2('vp-preview-play');
  if (playBtn) playBtn.innerHTML = '<i class="fa-solid fa-play"></i>';
};

const toggleVoicePreview = () => {
  const blob = _ST()._voiceBlob; if (!blob) return;
  const btn  = $2('vp-preview-play');
  if (_ST()._previewAudio) {
    _ST()._previewAudio.pause(); _ST()._previewAudio = null;
    if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i>';
    return;
  }
  const url  = URL.createObjectURL(blob);
  const audio = new Audio(url);
  _ST()._previewAudio = audio;
  if (btn) btn.innerHTML = '<i class="fa-solid fa-pause"></i>';
  audio.play().catch(() => toast2('Cannot play audio','err'));
  audio.onended = () => {
    _ST()._previewAudio = null; URL.revokeObjectURL(url);
    if (btn) btn.innerHTML = '<i class="fa-solid fa-play"></i>';
  };
};

const sendVoicePreview = () => {
  const blob = _ST()._voiceBlob, dur = _ST()._voiceDur; if (!blob) return;
  if (_ST()._previewAudio) { _ST()._previewAudio.pause(); _ST()._previewAudio = null; }
  const reader = new FileReader();
  reader.onload = ev => _sendDM({ audio: ev.target.result, duration: dur });
  reader.readAsDataURL(blob);
  discardVoice();
};

/* ═══════════════════════════════════════════════════════════════
   MESSAGE REACTIONS
═══════════════════════════════════════════════════════════════ */
let _reactionTargetId = null;

const showReactionPicker = (msgId, anchorEl) => {
  _reactionTargetId = msgId;
  const picker = $2('reaction-picker'); if (!picker) return;
  const chat   = $2('chat-msgs');
  const ar = anchorEl.getBoundingClientRect();
  const cr = chat ? chat.getBoundingClientRect() : { left:0, top:0 };
  picker.style.left   = Math.max(4, Math.min(ar.left - cr.left - 10, 200)) + 'px';
  picker.style.bottom = (chat ? chat.scrollHeight - anchorEl.offsetTop - anchorEl.offsetHeight : 60) + 16 + 'px';
  /* Position above the message bubble */
  picker.style.position = 'absolute';
  picker.classList.remove('hidden');
  /* Close on outside click */
  setTimeout(() => document.addEventListener('click', _closeReactionPicker, { once: true }), 10);
};

const _closeReactionPicker = () => {
  const picker = $2('reaction-picker'); if (picker) picker.classList.add('hidden');
  _reactionTargetId = null;
};

const addReaction = emoji => {
  _closeReactionPicker();
  const msgId = _reactionTargetId; if (!msgId) return;
  const me = cu(), cp = _ST().chatPartner; if (!cp) return;
  const all = _DB().msgs(), tid = [me,cp].sort().join('___');
  const thread = all[tid]; if (!thread) return;
  const msg = thread.find(m => m.id === msgId); if (!msg) return;
  msg.reactions = msg.reactions || {};
  if (msg.reactions[me] === emoji) { delete msg.reactions[me]; }
  else { msg.reactions[me] = emoji; }
  _DB().saveMsgs(all);
  _renderChat();
};

/* ═══════════════════════════════════════════════════════════════
   DELETE MESSAGE
═══════════════════════════════════════════════════════════════ */
const deleteMessage = msgId => {
  const me = cu(), cp = _ST().chatPartner; if (!cp) return;
  const all = _DB().msgs(), tid = [me,cp].sort().join('___');
  if (!all[tid]) return;
  all[tid] = all[tid].filter(m => m.id !== msgId);
  _DB().saveMsgs(all);
  _renderChat();
  toast2('Message deleted');
};

/* ═══════════════════════════════════════════════════════════════
   DISCOVER / SEARCH
═══════════════════════════════════════════════════════════════ */
function refreshDiscover() {
  loadDiscGrid(_ST().discTab || 'popular');
}

function discTab(btn, tab) {
  __2('.dtab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  _ST().discTab = tab;
  loadDiscGrid(tab);
}

function loadDiscGrid(tab) {
  const grid = $2('disc-grid'); if (!grid) return;
  grid.innerHTML = '';
  const me      = cu();
  const blocked = _DB().blocked(me);
  const friends = _DB().users()[me]?.friends || [];
  let posts = _DB().posts().filter(p => p.image && !blocked.includes(p.author));

  if (tab === 'popular') {
    posts = [...posts].sort((a,b) => (b.likes||[]).length - (a.likes||[]).length);
  } else if (tab === 'latest') {
    posts = [...posts].sort((a,b) => b.timestamp - a.timestamp);
  } else if (tab === 'friends') {
    const fset = new Set(friends);
    posts = posts.filter(p => fset.has(p.author) || p.author === me).sort((a,b) => b.timestamp - a.timestamp);
  }

  posts = posts.slice(0, 30);
  if (!posts.length) {
    grid.innerHTML = `<div style="grid-column:1/-1;padding:48px 20px;text-align:center;color:var(--t3);font-size:13px;font-weight:600;">${tab==='friends'?'Add friends to see their posts':'No posts yet'}</div>`;
    return;
  }
  posts.forEach(post => {
    const item = document.createElement('div'); item.className = 'disc-item';
    item.innerHTML = `<img src="${post.image}" alt="" loading="lazy"/><div class="disc-item-ov"><span class="disc-item-lc"><i class="fa-solid fa-heart"></i> ${(post.likes||[]).length}</span></div>`;
    item.onclick = () => LB.openPostViewer(post.id);
    grid.appendChild(item);
  });
}

function focusSearch() { const inp = $2('search-input'); if (inp) { inp.focus(); inp.select(); } }

function doSearch(query) {
  const clearBtn  = $2('sbar-clear');
  const resultsEl = $2('search-results');
  const disc      = $2('discover-content');
  query = (query || '').trim().toLowerCase();
  clearBtn?.classList.toggle('hidden', !query);
  if (query) {
    if (disc) disc.style.display = 'none';
    resultsEl?.classList.remove('hidden');
    if (resultsEl) resultsEl.innerHTML = '';
    const blocked = _DB().blocked(cu());
    const found   = Object.values(_DB().users()).filter(u =>
      u.username !== cu() && !blocked.includes(u.username) &&
      (u.username.toLowerCase().includes(query) || (u.name||'').toLowerCase().includes(query))
    );
    if (!found.length) {
      if (resultsEl) resultsEl.innerHTML = `<div class="empty-box" style="padding:40px 20px;"><div class="empty-planet"><i class="fa-solid fa-magnifying-glass"></i></div><h3>No results</h3><p>No users found for "<strong>${esc2(query)}</strong>"</p></div>`;
      return;
    }
    found.forEach(u => resultsEl?.appendChild(_buildSRItem(u)));
  } else {
    clearSearch();
  }
}

function clearSearch() {
  const inp = $2('search-input'); if (inp) inp.value = '';
  $2('sbar-clear')?.classList.add('hidden');
  const disc = $2('discover-content'); if (disc) disc.style.display = '';
  const res  = $2('search-results'); if (res) { res.classList.add('hidden'); res.innerHTML = ''; }
}

function _buildSRItem(user) {
  const me     = cu(), myData = _DB().users()[me] || {};
  const friends= myData.friends      || [];
  const sent   = myData.sentRequests || [];
  const isFr   = friends.includes(user.username);
  const isPend = sent.includes(user.username);
  const label  = isFr ? 'Friends' : isPend ? 'Requested' : 'Add';
  const cls    = (isFr || isPend) ? 'friended' : '';
  const active = isActiveNow(user.username);
  const div = document.createElement('div'); div.className = 'sr-item';
  div.innerHTML = `
    <div style="position:relative;flex-shrink:0;">
      <img class="sr-avatar" src="${av2(user.username)}" alt="" onclick="LB.openUserProfile('${esc2(user.username)}')"/>
      ${active?`<div style="position:absolute;bottom:1px;right:1px;width:11px;height:11px;background:var(--green);border:2px solid var(--bg);border-radius:50%;"></div>`:''}
    </div>
    <div class="sr-info" onclick="LB.openUserProfile('${esc2(user.username)}')">
      <div class="sr-name-row"><span class="sr-uname">${esc2(user.username)}</span>${ver2(user.username)?vbg2():''}</div>
      <span class="sr-fullname">${esc2(user.name||'')}</span>
    </div>
    <button class="sr-action ${cls}" onclick="searchFriendAction('${esc2(user.username)}',this)">${label}</button>`;
  return div;
}

function searchFriendAction(targetUsername, btn) {
  const users = _DB().users(), me = users[cu()]; if (!me) return;
  me.friends = me.friends || []; me.sentRequests = me.sentRequests || [];
  if (me.friends.includes(targetUsername)) { LB.openUserProfile(targetUsername); return; }
  if (me.sentRequests.includes(targetUsername)) { toast2('Request already sent'); return; }
  me.sentRequests.push(targetUsername);
  const target = users[targetUsername];
  if (target) { target.friendRequests = target.friendRequests||[]; target.friendRequests.push(cu()); }
  _DB().saveUsers(users);
  btn.textContent = 'Requested'; btn.classList.add('friended');
  toast2(`Request sent to @${targetUsername}`);
  _DB().pushNotif(targetUsername, { type:'friend_request', from:cu() });
  badges();
}

/* ═══════════════════════════════════════════════════════════════
   VIEW OTHER PROFILE
═══════════════════════════════════════════════════════════════ */
function openUserProfile(username) {
  if (username === cu()) { LB.goTo('page-profile'); return; }
  if (_DB().isBlocked(cu(), username)) { toast2('You have blocked this user.','err'); return; }
  _ST().viewingProfile = username;
  const users = _DB().users(), user = users[username];
  if (!user) { toast2('User not found','err'); return; }

  const me       = users[cu()] || {};
  const friends  = me.friends        || [];
  const sent     = me.sentRequests   || [];
  const incoming = me.friendRequests || [];
  const isFriend    = friends.includes(username);
  const isPending   = sent.includes(username);
  const hasIncoming = incoming.includes(username);

  const set  = (id,val)=>{const el=$2(id);if(el)el.textContent=val;};
  const setS = (id,src)=>{const el=$2(id);if(el)el.src=src;};

  set('vp-hdr-username', username);
  setS('vp-avatar', user.avatar || av2(username));
  set('vp-fullname',    user.name || '');
  set('vp-username-sub',`@${username}`);
  set('vp-bio-text',    user.bio  || '');
  set('vp-locked-name', username);

  const vb = $2('vp-verified'); if (vb) vb.classList.toggle('hidden', !ver2(username));

  const userPosts = _DB().posts().filter(p => p.author === username);
  set('vp-stat-posts',   userPosts.length);
  set('vp-stat-friends', (user.friends||[]).length);
  set('vp-stat-mutual',  friends.filter(f=>(user.friends||[]).includes(f)).length);

  const ring = $2('vp-story-ring');
  if (ring) ring.classList.toggle('hidden', !LB._hasActiveStory(username));

  const btn  = $2('vp-friend-btn');
  const msgB = $2('vp-msg-btn');

  if (isFriend) {
    btn.innerHTML = '<i class="fa-solid fa-user-check"></i> Friends';
    btn.className = 'btn-outline-full vp-friend-btn';
    msgB?.classList.remove('hidden');
  } else if (hasIncoming) {
    btn.innerHTML = '<i class="fa-solid fa-user-plus"></i> Accept Request';
    btn.className = 'btn-primary vp-friend-btn';
    msgB?.classList.add('hidden');
  } else if (isPending) {
    btn.innerHTML = '<i class="fa-solid fa-clock"></i> Requested';
    btn.className = 'btn-ghost vp-friend-btn';
    msgB?.classList.add('hidden');
  } else {
    btn.innerHTML = '<i class="fa-solid fa-user-plus"></i> Add Friend';
    btn.className = 'btn-primary vp-friend-btn';
    msgB?.classList.add('hidden');
  }

  const lockedEl = $2('vp-locked'), gridEl = $2('vp-grid');
  if (gridEl) gridEl.innerHTML = '';

  if (isFriend) {
    if (lockedEl) lockedEl.style.display = 'none';
    gridEl?.classList.remove('hidden');
    if (!userPosts.length) {
      if (gridEl) gridEl.innerHTML = '<div class="grid-empty"><i class="fa-regular fa-image"></i><p>No posts yet</p></div>';
    } else {
      userPosts.sort((a,b)=>b.timestamp-a.timestamp).forEach(post => {
        if (!post.image) return;
        const item = document.createElement('div'); item.className = 'pg-item';
        item.innerHTML = `<img src="${post.image}" alt="" loading="lazy"/><div class="pg-item-ov"><span><i class="fa-solid fa-heart"></i> ${(post.likes||[]).length}</span></div>`;
        item.onclick = () => LB.openPostViewer(post.id); gridEl.appendChild(item);
      });
    }
  } else {
    if (lockedEl) lockedEl.style.display = '';
    gridEl?.classList.add('hidden');
  }
  LB.goTo('page-view-profile');
}

function toggleFriendAction() {
  const vp = _ST().viewingProfile; if (!vp) return;
  const users = _DB().users(), me = users[cu()]; if (!me) return;
  me.friends = me.friends||[]; me.sentRequests = me.sentRequests||[]; me.friendRequests = me.friendRequests||[];
  const target = users[vp], isFriend = me.friends.includes(vp), isPending = me.sentRequests.includes(vp), hasIncoming = me.friendRequests.includes(vp);
  if (isFriend) {
    conf2('Unfriend',`Remove @${vp} as a friend?`,'fa-user-minus',()=>{
      const u2=_DB().users(),m2=u2[cu()],t2=u2[vp];
      m2.friends=(m2.friends||[]).filter(f=>f!==vp);
      if(t2)t2.friends=(t2.friends||[]).filter(f=>f!==cu());
      _DB().saveUsers(u2); toast2('Unfriended'); openUserProfile(vp);
    }); return;
  }
  if (hasIncoming) { acceptFriend(vp); return; }
  if (isPending) {
    me.sentRequests=me.sentRequests.filter(u=>u!==vp);
    if(target)target.friendRequests=(target.friendRequests||[]).filter(u=>u!==cu());
    _DB().saveUsers(users); toast2('Request cancelled'); openUserProfile(vp); return;
  }
  me.sentRequests.push(vp);
  if(target){target.friendRequests=target.friendRequests||[];target.friendRequests.push(cu());}
  _DB().saveUsers(users); toast2('Friend request sent');
  _DB().pushNotif(vp,{type:'friend_request',from:cu()}); badges(); openUserProfile(vp);
}

function acceptFriend(fromUsername) {
  const users=_DB().users(),me=users[cu()],them=users[fromUsername];
  if(!me||!them)return;
  me.friendRequests  =(me.friendRequests||[]).filter(u=>u!==fromUsername);
  them.sentRequests  =(them.sentRequests||[]).filter(u=>u!==cu());
  me.friends   =[...new Set([...(me.friends||[]),   fromUsername])];
  them.friends =[...new Set([...(them.friends||[]), cu()])];
  _DB().saveUsers(users);
  _DB().pushNotif(fromUsername,{type:'friend_accepted',from:cu()});
  toast2(`You and @${fromUsername} are now friends`);
  badges(); refreshNotifications(); LB.refreshOwnProfile(); LB.refreshFeed();
  if(_ST().viewingProfile===fromUsername) openUserProfile(fromUsername);
}

function declineFriend(fromUsername) {
  const users=_DB().users(),me=users[cu()],them=users[fromUsername];
  me.friendRequests=(me.friendRequests||[]).filter(u=>u!==fromUsername);
  if(them)them.sentRequests=(them.sentRequests||[]).filter(u=>u!==cu());
  _DB().saveUsers(users); toast2('Request declined'); refreshNotifications(); LB.refreshOwnProfile();
}

function vpMore() {
  const vp=_ST().viewingProfile; if(!vp) return;
  const me=_DB().users()[cu()]||{}, isFr=(me.friends||[]).includes(vp), isBlk=_DB().isBlocked(cu(),vp);
  const hasStory=LB._hasActiveStory(vp);
  const body=$2('sheet-body'); body.innerHTML='';
  if(hasStory) sBtn(body,'fa-circle-play','View Story','',()=>{close2('modal-sheet');LB.openStoryViewer(vp);});
  if(isFr)     sBtn(body,'fa-comment','Message','',()=>{close2('modal-sheet');openDMChat(vp);});
  sBtn(body,isBlk?'fa-circle-check':'fa-ban',isBlk?'Unblock User':'Block User',isBlk?'':'danger',()=>{
    close2('modal-sheet');
    if(isBlk) unblockUser(vp);
    else conf2('Block User',`Block @${vp}?`,'fa-ban',()=>blockUser(vp));
  });
  sBtn(body,'fa-flag','Report User','danger',()=>{close2('modal-sheet');toast2('Reported. Thank you');});
  open2('modal-sheet');
}

function blockUser(t) {
  _DB().blockUser(cu(),t);
  const users=_DB().users(),me=users[cu()],them=users[t];
  if(me)   me.friends   =(me.friends||[]).filter(f=>f!==t);
  if(them) them.friends =(them.friends||[]).filter(f=>f!==cu());
  _DB().saveUsers(users); toast2(`@${t} blocked`);
  LB.goTo('page-home',false); _ST().pageHistory=[]; LB.refreshFeed();
}
function unblockUser(t) { _DB().unblockUser(cu(),t); toast2(`@${t} unblocked`); openUserProfile(t); }
function openDMfromProfile() { const vp=_ST().viewingProfile; if(vp) openDMChat(vp); }
function openPartnerProfile() { const cp=_ST().chatPartner; if(cp) openUserProfile(cp); }

/* ═══════════════════════════════════════════════════════════════
   EDIT PROFILE
═══════════════════════════════════════════════════════════════ */
function populateEditForm() {
  const me=cu(); if(!me)return;
  const user=_DB().users()[me]; if(!user)return;
  const av=$2('ep-avatar');   if(av)  av.src   =user.avatar||av2(me);
  const nm=$2('ep-name');     if(nm)  nm.value  =user.name     ||'';
  const un=$2('ep-username'); if(un)  un.value  =user.username ||'';
  const bio=$2('ep-bio');     if(bio) bio.value =user.bio      ||'';
  const em=$2('ep-email');    if(em)  em.value  =user.email    ||'';
  const ph=$2('ep-phone');    if(ph)  ph.value  =user.phone    ||'';
  const pw=$2('ep-password'); if(pw)  pw.value  ='';
  const ic=$2('ep-un-icon');  if(ic){ic.textContent='';ic.className='fcheck';}
  const hi=$2('ep-un-hint');  if(hi){hi.textContent='';hi.className='fhint-msg';}
  const er=$2('ep-err');      if(er) er.classList.add('hidden');
}

function saveProfile() {
  const me=cu(),users=_DB().users(),user=users[me]; if(!user)return;
  const newName  =($2('ep-name')?.value||'').trim();
  const newUN    =($2('ep-username')?.value||'').trim().toLowerCase();
  const newBio   =($2('ep-bio')?.value||'').trim();
  const newEmail =($2('ep-email')?.value||'').trim().toLowerCase();
  const newPhone =($2('ep-phone')?.value||'').trim();
  const newPwd   =$2('ep-password')?.value||'';
  const errEl    =$2('ep-err');
  const showErr  =msg=>{if(errEl){errEl.textContent=msg;errEl.classList.remove('hidden');}};

  if(!newName)                                           {showErr('Display name is required.');return;}
  if(!newUN||newUN.length<3)                             {showErr('Username: min 3 characters.');return;}
  if(!/^[a-z0-9_.]+$/.test(newUN))                      {showErr('Letters, numbers, _ and . only.');return;}
  if(users[newUN]&&newUN!==me)                           {showErr('That username is already taken.');return;}
  if(newEmail&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)){showErr('Please enter a valid email.');return;}
  if(newPhone&&!/^[\+\d\s\-\(\)]{7,15}$/.test(newPhone)){showErr('Please enter a valid phone number.');return;}
  const emailTaken=newEmail&&Object.entries(users).some(([k,u])=>k!==me&&(u.email||'').toLowerCase()===newEmail);
  if(emailTaken){showErr('That email is already in use.');return;}
  if(newPwd&&newPwd.length<6){showErr('Password: min 6 characters.');return;}
  errEl?.classList.add('hidden');

  user.name=newName; user.bio=newBio; user.email=newEmail; user.phone=newPhone;
  if(newPwd) user.password=newPwd;

  if(newUN!==me){
    _migrateUsername(me,newUN,users);
    _ST().cu=newUN; _DB()._s('lb_session',{username:newUN});
  } else {
    _DB().saveUsers(users);
  }
  toast2('Profile updated'); LB.goBack();
  setTimeout(()=>{LB.refreshOwnProfile();navAv();},60);
}

function _migrateUsername(oldUN,newUN,users){
  const user=users[oldUN]; user.username=newUN; users[newUN]=user; delete users[oldUN];
  const remap=arr=>(arr||[]).map(u=>u===oldUN?newUN:u);
  Object.values(users).forEach(u=>{u.friends=remap(u.friends);u.friendRequests=remap(u.friendRequests);u.sentRequests=remap(u.sentRequests);});
  _DB().saveUsers(users);
  const posts=_DB().posts();
  posts.forEach(p=>{if(p.author===oldUN)p.author=newUN;p.likes=remap(p.likes);(p.comments||[]).forEach(c=>{if(c.author===oldUN)c.author=newUN;});});
  _DB().savePosts(posts);
  const stories=_DB().stories(); stories.forEach(s=>{if(s.author===oldUN)s.author=newUN;}); _DB().saveStories(stories);
  const msgs=_DB().msgs(),newMsgs={};
  Object.entries(msgs).forEach(([tid,thread])=>{const nt=tid.split('___').map(u=>u===oldUN?newUN:u).sort().join('___');newMsgs[nt]=thread.map(m=>({...m,sender:m.sender===oldUN?newUN:m.sender}));});
  _DB().saveMsgs(newMsgs);
  const allN=_DB()._g('lb_notifs')||{},newN={};
  Object.entries(allN).forEach(([u,list])=>{newN[u===oldUN?newUN:u]=list.map(n=>({...n,from:n.from===oldUN?newUN:n.from}));});
  _DB()._s('lb_notifs',newN);
  ['lb_settings','lb_blocked'].forEach(k=>{const a=_DB()._g(k)||{};if(a[oldUN]){a[newUN]=a[oldUN];delete a[oldUN];_DB()._s(k,a);} });
  const seenVal=_DB()._g(`lb_seen_${oldUN}`);
  if(seenVal){_DB()._s(`lb_seen_${newUN}`,seenVal);_DB()._d(`lb_seen_${oldUN}`);}
}

/* ═══════════════════════════════════════════════════════════════
   NOTIFICATIONS
═══════════════════════════════════════════════════════════════ */
function refreshNotifications() {
  const me=cu(); if(!me)return;
  const allN=_DB()._g('lb_notifs')||{},notifs=allN[me]||[];
  const list=$2('notif-list'),empty=$2('notif-empty');
  if(!list)return;
  list.querySelectorAll('.notif-item').forEach(e=>e.remove());
  notifs.forEach(n=>n.read=true); allN[me]=notifs; _DB()._s('lb_notifs',allN); badges();
  if(!notifs.length){if(empty)empty.style.display='';return;}
  if(empty) empty.style.display='none';
  const users=_DB().users(),posts=_DB().posts(),meData=users[me]||{};
  notifs.forEach(n=>{
    const post=n.postId?posts.find(p=>p.id===n.postId):null;
    const alreadyFr=(meData.friends||[]).includes(n.from);
    const reqExists=(meData.friendRequests||[]).includes(n.from);
    let text='',extra='';
    if(n.type==='like')         text=`<strong>${esc2(n.from)}</strong> liked your post`;
    else if(n.type==='comment') text=`<strong>${esc2(n.from)}</strong> commented: "${esc2(n.text||'')}"`;
    else if(n.type==='friend_request'){
      text=`<strong>${esc2(n.from)}</strong> sent you a friend request`;
      if(reqExists&&!alreadyFr) extra=`<div class="notif-fr-acts"><button class="notif-accept" onclick="LB.acceptFriend('${esc2(n.from)}')">Accept</button><button class="notif-decline" onclick="LB.declineFriend('${esc2(n.from)}')">Decline</button></div>`;
      else if(alreadyFr) text=`<strong>${esc2(n.from)}</strong> is now your friend`;
    } else if(n.type==='friend_accepted') text=`<strong>${esc2(n.from)}</strong> accepted your friend request`;
    const item=document.createElement('div'); item.className='notif-item';
    item.innerHTML=`<img class="notif-av" src="${av2(n.from)}" alt="" onclick="LB.openUserProfile('${esc2(n.from)}')"/><div class="notif-body"><p class="notif-text">${text}</p>${extra}<p class="notif-time">${ago2(n.ts)}</p></div>${post?.image?`<img class="notif-post-thumb" src="${post.image}" alt="" onclick="LB.openPostViewer('${esc2(n.postId)}')"/>`:''}`;
    list.appendChild(item);
  });
}

/* ═══════════════════════════════════════════════════════════════
   MESSAGES LIST
═══════════════════════════════════════════════════════════════ */
function refreshDMList() {
  const me=cu(); if(!me)return;
  const users=_DB().users(),msgs=_DB().msgs();
  const list=$2('dm-list'),empty=$2('dm-empty'); if(!list)return;
  list.querySelectorAll('.dm-item').forEach(e=>e.remove());
  const friends=(users[me]?.friends||[]).filter(f=>!_DB().isBlocked(me,f));
  if(!friends.length){if(empty)empty.style.display='';return;}
  if(empty) empty.style.display='none';
  friends.map(f=>{const tid=_threadId(me,f),thread=msgs[tid]||[],last=thread[thread.length-1];return{f,last,ts:last?.ts||0};})
    .sort((a,b)=>b.ts-a.ts)
    .forEach(({f,last})=>{
      const fu=users[f]||{name:f},active=isActiveNow(f);
      const item=document.createElement('div'); item.className='dm-item';
      item.innerHTML=`
        <div class="dm-av-wrap">
          <img class="dm-av" src="${av2(f)}" alt=""/>
          ${active?`<div class="dm-unread-dot" style="background:var(--green)"></div>`:''}
        </div>
        <div class="dm-body">
          <div class="dm-name">${esc2(fu.name||f)}${ver2(f)?vbg2():''}</div>
          <div class="dm-preview">${last?(last.audio?'Voice message':esc2(last.text||'Photo')):'Say hello!'}</div>
        </div>
        <span class="dm-time">${last?ago2(last.ts):''}</span>`;
      item.onclick=()=>openDMChat(f);
      list.insertBefore(item,empty);
    });
}

function newMessage() {
  const me=cu(),friends=(_DB().users()[me]?.friends||[]).filter(f=>!_DB().isBlocked(me,f));
  if(!friends.length){toast2('Add friends first');return;}
  const body=$2('sheet-body'); body.innerHTML='';
  friends.forEach(f=>{const fu=_DB().users()[f];sBtn(body,'fa-comment',fu?.name||f,'',()=>{close2('modal-sheet');openDMChat(f);});});
  open2('modal-sheet');
}

/* ═══════════════════════════════════════════════════════════════
   DM CHAT
═══════════════════════════════════════════════════════════════ */
const _threadId=(a,b)=>[a,b].sort().join('___');

function openDMChat(partnerUsername) {
  _stopTypingPoll(); clearInterval(_statusPollInterval);
  _ST().chatPartner=partnerUsername; _ST()._partnerTyping=false;
  const partner=_DB().users()[partnerUsername]||{};
  const pav=$2('chat-pav');   if(pav)  pav.src=av2(partnerUsername);
  const pnm=$2('chat-pname'); if(pnm)  pnm.textContent=partner.name||partnerUsername;
  const txt=$2('chat-text');  if(txt)  txt.value='';
  /* Reset voice preview if open */
  discardVoice();
  _updateStatusUI();
  _renderChat();
  LB.goTo('page-dm-chat');
  setTimeout(()=>{_startTypingPoll();_statusPollInterval=setInterval(_updateStatusUI,5000);},200);
}

/* Override goBack to clean up chat polls */
const _origGoBack=LB.goBack;
LB.goBack=()=>{
  if(_ST().currentPage==='page-dm-chat'){
    _stopTypingPoll(); clearInterval(_statusPollInterval);
    const me=cu(),cp=_ST().chatPartner;
    if(me&&cp) localStorage.removeItem(_typingKey(me,cp));
    discardVoice();
  }
  _origGoBack();
};

function _renderChat() {
  const wrap=$2('chat-msgs'); if(!wrap)return;
  wrap.innerHTML='';
  const me=cu(),cp=_ST().chatPartner;
  const thread=(_DB().msgs()[_threadId(me,cp)]||[]);
  if(!thread.length){wrap.innerHTML=`<div style="text-align:center;padding:52px 20px;color:var(--t3);font-size:13px;font-weight:600;">No messages yet. Say hello!</div>`;return;}
  let lastDate='';
  thread.forEach(m=>{
    const d=new Date(m.ts).toLocaleDateString('en-US',{month:'short',day:'numeric'});
    if(d!==lastDate){const sep=document.createElement('div');sep.className='msg-date-sep';sep.innerHTML=`<span>${d}</span>`;wrap.appendChild(sep);lastDate=d;}
    wrap.appendChild(_buildBubble(m,me));
  });
  setTimeout(()=>wrap.scrollTop=wrap.scrollHeight,30);
}

function _buildBubble(msg,me){
  const isSent=msg.sender===me;
  const wrap=document.createElement('div'); wrap.className=`msg-wrap ${isSent?'sent':'received'}`;

  let content='';
  if(msg.audio){
    const dur=msg.duration||0;
    const bars=Array.from({length:20},(_,i)=>`<div class="msg-voice-bar" style="height:${8+Math.round(Math.sin(i*.7)*8)}px"></div>`).join('');
    content=`<div class="msg-voice" onclick="LB.playVoice(this,'${msg.audio}')"><div class="msg-voice-play"><i class="fa-solid fa-play"></i></div><div class="msg-voice-wave">${bars}</div><span class="msg-voice-dur">${dur}s</span></div>`;
  } else if(msg.image){
    content=`<div class="msg-bubble"><img src="${msg.image}" alt="" onclick="LB.openLightbox(this.src)"/></div>`;
  } else if(msg.sharedPostId){
    content=`<div class="msg-bubble" style="font-size:13px;opacity:.9;"><i class="fa-solid fa-paper-plane" style="margin-right:6px"></i>Shared a post</div>`;
  } else {
    content=`<div class="msg-bubble">${esc2(msg.text)}</div>`;
  }

  /* Reactions */
  const reactions=msg.reactions||{};
  const reactionEntries=Object.entries(reactions);
  const reactionHTML=reactionEntries.length
    ? `<div class="msg-reaction" onclick="LB.showReactionPicker('${msg.id}',this)">${[...new Set(Object.values(reactions))].join('')} <span style="font-size:11px;font-weight:700;color:var(--t2)">${reactionEntries.length}</span></div>`
    : '';

  /* Timestamp */
  const timeStr=new Date(msg.ts).toLocaleTimeString('en-US',{hour:'2-digit',minute:'2-digit',hour12:true});

  /* Delete button (own messages only) */
  const delBtn = isSent ? `<button class="msg-delete-btn" onclick="LB.deleteMessage('${msg.id}')"><i class="fa-solid fa-trash"></i></button>` : '';

  wrap.innerHTML=`${delBtn}${content}${reactionHTML}<span class="msg-time">${timeStr}</span>`;

  /* Long-press to react */
  wrap.addEventListener('contextmenu', e => { e.preventDefault(); LB.showReactionPicker(msg.id, wrap); });

  return wrap;
}

let _currentAudio=null;
function playVoice(btn,audioSrc){
  if(_currentAudio){_currentAudio.pause();_currentAudio=null;}
  const playIcon=btn.querySelector('.msg-voice-play i');
  _currentAudio=new Audio(audioSrc);
  playIcon.className='fa-solid fa-pause';
  _currentAudio.play().catch(()=>{toast2('Cannot play audio','err');playIcon.className='fa-solid fa-play';});
  _currentAudio.onended=()=>{playIcon.className='fa-solid fa-play';_currentAudio=null;};
  _currentAudio.onerror=()=>{playIcon.className='fa-solid fa-play';toast2('Audio error','err');};
}

function sendMessage(){
  const inp=$2('chat-text'),text=(inp?.value||'').trim();
  if(!text||!_ST().chatPartner)return;
  _sendDM({text}); inp.value='';
  const me=cu(),cp=_ST().chatPartner;
  localStorage.removeItem(_typingKey(me,cp));
}

function sendChatPhoto(e){
  const file=e.target.files[0]; if(!file)return;
  const reader=new FileReader();
  reader.onload=async(ev)=>{const c=await LB.processMsgPhoto(ev.target.result);_sendDM({image:c});};
  reader.readAsDataURL(file); e.target.value='';
}

function _sendDM(data){
  const me=cu(),cp=_ST().chatPartner;
  _DB().touchSeen(me);
  const all=_DB().msgs(),tid=_threadId(me,cp);
  if(!all[tid])all[tid]=[];
  all[tid].push({id:uid2(),sender:me,text:data.text||'',image:data.image||'',audio:data.audio||'',duration:data.duration||0,sharedPostId:data.sharedPostId||'',ts:Date.now(),read:false});
  if(all[tid].length>200)all[tid]=all[tid].slice(-200);
  _DB().saveMsgs(all);
  _renderChat();
}

/* ═══════════════════════════════════════════════════════════════
   EXTEND window.LB
═══════════════════════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded',()=>{
  setTimeout(()=>{
    if(!window.LB){console.error('Orbit: script.js must load before script_part2.js');return;}
    Object.assign(window.LB,{
      /* Reactions */
      showReactionPicker, addReaction,
      /* Delete message */
      deleteMessage,
      /* Voice preview */
      startVoice, stopVoice,
      discardVoice, toggleVoicePreview, sendVoicePreview,
      /* Typing */
      onTyping,
      /* Playback */
      playVoice,
      /* Discover / Search */
      refreshDiscover, discTab, loadDiscGrid,
      focusSearch, doSearch, clearSearch, searchFriendAction,
      /* Profiles */
      openUserProfile,
      toggleFriendAction, acceptFriend, declineFriend,
      vpMore, blockUser, unblockUser,
      openDMfromProfile, openPartnerProfile,
      vpViewStory: ()=>{ const vp=_ST().viewingProfile; if(vp)LB.openStoryViewer(vp); },
      /* Edit profile */
      populateEditForm, saveProfile,
      /* Notifications */
      refreshNotifications,
      /* Messages */
      refreshDMList, newMessage,
      openDMChat, sendMessage, sendChatPhoto,
    });
    console.log('Orbit v2 fully loaded.');
  },30);
});
