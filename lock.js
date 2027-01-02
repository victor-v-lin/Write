// vLin Labs lock. The same file is in every app: change it in all of them, and keep privacy.html true.
// Personal content is encrypted on the device (AES-256-GCM) before it is stored. One account has:
//   apps/write/users/{uid}/vault/key    its main key, wrapped with a code; "auto" holds that code
//   apps/write/users/{uid}/vault/pair   its sharing key pair, the secret half wrapped with the main key
//   users_public/{uid}.pub              the public half, which friends encrypt for
// With "auto" (everyone, unless they chose otherwise) signing in is all it takes: the key is kept in the account, which
// the rules open only to its owner. That also means whoever runs the database could work it out, so never tell people
// that vLin Labs can't read their content. Without "auto", the person keeps a recovery code themselves and only it opens
// their content. That was asked of everyone for a short time on January 2, 2027; those people keep it until they turn it off.
(() => {
  'use strict';
  const APP = document.currentScript.dataset.app, QUIET = document.currentScript.hasAttribute('data-quiet');
  const SHARES = ['altar', 'say'].includes(APP); // Only these need friends to find a key.
  const PROJECT = 'vlin-630d0', API_KEY = 'AIzaSyD_CiPknKkEIpnDzDlQUPzX5N9OeJQyClY';
  const ROOT = `projects/${PROJECT}/databases/(default)/documents`, DOCS = `https://firestore.googleapis.com/v1/${ROOT}`;
  const S = crypto.subtle, utf = new TextEncoder(), ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // No I, L, O or U to misread.
  const zh = () => document.documentElement.lang.startsWith('zh');
  const L = (en, tw) => zh() ? tw : en;

  /* ---------- bytes ---------- */
  const random = n => crypto.getRandomValues(new Uint8Array(n));
  const b64 = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const url64 = u => b64(u).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const join = (...parts) => { const o = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return o; };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

  /* ---------- locking ---------- */
  const tidy = s => String(s).toUpperCase().replace(/[IL]/g, '1').replace(/O/g, '0').replace(/[^0-9A-Z]/g, '');
  const pretty = s => tidy(s).match(/.{1,4}/g)?.join('-') || '';
  const aes = raw => S.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function shut(key, bytes, where) { const iv = random(12); return join(iv, new Uint8Array(await S.encrypt({ name: 'AES-GCM', iv, additionalData: utf.encode(where) }, key, bytes))); }
  const undo = async (key, bytes, where) => new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: utf.encode(where) }, key, bytes.slice(12)));
  async function derive(raw, info, salt = '', type = { name: 'AES-GCM', length: 256 }, use = ['encrypt', 'decrypt']) {
    return S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: utf.encode(salt), info: utf.encode(info) }, await S.importKey('raw', raw, 'HKDF', false, ['deriveKey']), type, false, use);
  }
  // Spaces round the size up, so it says little about the length.
  const padded = (value, to) => { const s = JSON.stringify(value), n = utf.encode(s).length; return utf.encode(s + ' '.repeat((to - n % to) % to)); };
  const parse = bytes => JSON.parse(new TextDecoder().decode(bytes));
  const fromCode = (code, uid) => derive(utf.encode(tidy(code)), 'vlin-lock-1', uid); // 120 random bits: cannot be guessed.
  const label = (uid, kid) => `vlin-lock-1/${uid}/${kid}`;

  /* ---------- this device's copy of the key ---------- */
  const store = (mode, fn) => new Promise((ok, no) => {
    const r = indexedDB.open('vlin-lock', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('keys', { keyPath: ['uid', 'app'] });
    r.onerror = () => no(r.error);
    r.onsuccess = () => { try { const t = r.result.transaction('keys', mode), q = fn(t.objectStore('keys')); t.oncomplete = () => { r.result.close(); ok(q?.result); }; t.onerror = t.onabort = () => { r.result.close(); no(t.error); }; } catch (e) { r.result.close(); no(e); } };
  });
  const keep = r => store('readwrite', s => s.put(r)).catch(() => {});
  const found = async uid => { try { return await store('readonly', s => s.getAll(IDBKeyRange.bound([uid], [uid, []]))) || []; } catch { return []; } };

  /* ---------- database, over plain requests so it works beside any version of the SDK ---------- */
  const wrapV = v => v === null ? { nullValue: null } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : v instanceof Uint8Array ? { bytesValue: b64(v) } : v instanceof Date ? { timestampValue: v.toISOString() } : { stringValue: String(v) };
  const fieldsOf = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, wrapV(v)]));
  async function call(method, url, body) {
    let r;
    try { r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + await user.token(), ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }); }
    catch (_) { throw Object.assign(Error('offline'), { code: 'offline' }); }
    if (r.status === 404 && method !== 'POST') return null;
    if (!r.ok) throw Object.assign(Error('http ' + r.status), { code: r.status });
    return r.json().catch(() => ({}));
  }
  const at = path => `${DOCS}/${path.split('/').map(encodeURIComponent).join('/')}`;
  const getDoc = path => call('GET', at(path));
  const putDoc = (path, data, when) => call('PATCH', `${at(path)}?${Object.keys(data).map(k => 'updateMask.fieldPaths=' + k).join('&')}${when ? '&' + when : ''}`, { fields: fieldsOf(data) });
  const isTaken = e => e.code === 409 || e.code === 412 || e.code === 400;
  const vaultPath = () => `apps/write/users/${user.uid}/vault/`;

  /* ---------- state: off, checking, locked (this device needs a code the person keeps), open, offline, error ---------- */
  let user = null, state = 'off', rec = null, vault = null, turn = 0, checking = null;
  const set = s => { const was = state; state = s; if (was !== s) { api.onchange?.(s); if (s === 'locked') ask(); if (s === 'open') offer(); } };

  async function complete(r) { // Everything that follows from the main key. Write keeps only part of it.
    if (r.mac && r.priv && r.pub) return r;
    const { uid } = user, raw = await undo(await fromCode(r.code, uid), vault.key, label(uid, vault.kid));
    const key = await aes(raw), mac = await derive(raw, 'vlin-names-1', uid, { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign']);
    const where = kid => `vlin-pair-1/${uid}/${kid}`;
    let d = await getDoc(vaultPath() + 'pair');
    if (!d || d.fields.kid.stringValue !== vault.kid) {
      const pair = await S.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
      const secret = new Uint8Array(await S.exportKey('pkcs8', pair.privateKey)), pub = url64(new Uint8Array(await S.exportKey('raw', pair.publicKey)));
      try { await putDoc(vaultPath() + 'pair', { kid: vault.kid, pub, priv: await shut(key, secret, where(vault.kid)) }, d ? 'currentDocument.updateTime=' + encodeURIComponent(d.updateTime) : 'currentDocument.exists=false'); }
      catch (e) { if (!isTaken(e)) throw e; } // Another device or app got there first.
      d = await getDoc(vaultPath() + 'pair');
      if (d?.fields.kid.stringValue !== vault.kid) throw Error('pair');
    }
    const priv = await S.importKey('pkcs8', await undo(key, un64(d.fields.priv.bytesValue), where(vault.kid)), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']);
    return { ...r, uid, key, mac, priv, pub: d.fields.pub.stringValue };
  }
  async function unlock(r) { const mine = turn, full = { ...await complete(r), app: APP, auto: Boolean(vault.auto) }; if (mine !== turn) return; rec = full; pairs.clear(); await keep(rec); if (mine !== turn) return; set('open'); publish().catch(() => {}); }

  // A key for an account that has none, or a fresh one when a lost code is given up. Nobody has to do anything.
  async function begin(replacing) {
    const mine = turn, { uid } = user, raw = random(32), code = Array.from(random(24), b => ABC[b & 31]).join(''), kid = Array.from(random(8), b => b.toString(16).padStart(2, '0')).join('');
    const key = await shut(await fromCode(code, uid), raw, label(uid, kid));
    try { await putDoc(vaultPath() + 'key', { v: 1, kid, key, auto: code, at: new Date() }, replacing ? 'currentDocument.updateTime=' + encodeURIComponent(replacing) : 'currentDocument.exists=false'); }
    catch (e) { if (!isTaken(e)) throw e; if (mine === turn) { checking = null; setTimeout(check, 300); } return; } // Another device or app got there first.
    if (mine !== turn) return;
    vault = { kid, key, auto: code };
    await unlock({ uid, app: APP, kid, code });
  }

  // Looks at the account's key. Without a connection, a device that already has the key carries on with it.
  function check() {
    if (!user) return Promise.resolve();
    return checking ||= (async () => {
      const mine = turn, { uid } = user;
      if (state === 'off') set('checking');
      try {
        const d = await getDoc(vaultPath() + 'key'); if (mine !== turn) return;
        if (!d) { rec = null; await begin(); return; }
        vault = { kid: d.fields.kid.stringValue, key: un64(d.fields.key.bytesValue), auto: d.fields.auto?.stringValue || '', time: d.updateTime };
        if (rec?.kid === vault.kid) { if (rec.auto !== Boolean(vault.auto)) { rec = { ...rec, auto: Boolean(vault.auto) }; await keep(rec); api.onchange?.('open'); } set('open'); return; }
        const all = await found(uid), r = all.find(k => k.kid === vault.kid && k.app === APP && k.pub) || all.find(k => k.kid === vault.kid && k.pub) || all.find(k => k.kid === vault.kid);
        if (mine !== turn) return;
        if (r) await unlock(r); else if (vault.auto) await unlock({ uid, app: APP, kid: vault.kid, code: vault.auto }); else { rec = null; set('locked'); }
      } catch (e) {
        if (mine !== turn || state === 'open') return;
        const r = (await found(uid)).find(k => k.app === APP && k.pub); if (mine !== turn) return;
        if (r && e.code === 'offline') { rec = r; set('open'); } else set(e.code === 'offline' ? 'offline' : 'error');
      } finally { if (mine === turn) checking = null; }
    })();
  }
  addEventListener('online', () => { if (user) check(); });
  document.addEventListener('visibilitychange', () => { if (user && !document.hidden && state !== 'off') check(); });

  // The public half goes where friends' apps look for it. Only a confirmed email may do this.
  async function publish() {
    if (!user?.verified || !SHARES) return;
    const path = 'users_public/' + user.uid, d = await getDoc(path);
    if (d?.fields.pub?.stringValue === rec.pub) return;
    await putDoc(path, d ? { pub: rec.pub } : { uid: user.uid, email: user.email, displayName: (user.name || user.email).slice(0, 200), pub: rec.pub });
  }

  /* ---------- sharing with friends ---------- */
  const PUBS = 'vlin_pubs', asked = new Map(), pairs = new Map();
  const known = () => { try { return JSON.parse(localStorage.getItem(PUBS)) || {}; } catch { return {}; } };
  // A friend's public key, or null when they haven't saved a recovery code yet.
  async function pubOf(uid) {
    if (uid === user?.uid) return rec?.pub || null;
    const was = asked.get(uid); if (was && Date.now() - was.at < (was.pub ? 3e5 : 2e4)) return was.pub;
    try {
      const pub = (await getDoc('users_public/' + uid))?.fields.pub?.stringValue || null;
      asked.set(uid, { pub, at: Date.now() });
      if (pub) try { localStorage.setItem(PUBS, JSON.stringify({ ...known(), [uid]: pub })); } catch {}
      return pub;
    } catch (_) { return known()[uid] || null; }
  }
  // The key two people share. Each works it out from their own secret half and the other's public half.
  function pairKey(pub) {
    if (!pairs.has(pub)) {
      const mine = rec;
      const p = (async () => {
        const other = await S.importKey('raw', un64(pub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
        return derive(new Uint8Array(await S.deriveBits({ name: 'ECDH', public: other }, mine.priv, 256)), 'vlin-share-1/' + [mine.pub, pub].sort().join('/'));
      })();
      pairs.set(pub, p); p.catch(() => pairs.delete(pub));
    }
    return pairs.get(pub);
  }
  const tagOf = async pub => new Uint8Array(await S.digest('SHA-256', utf.encode(pub))).slice(0, 4);
  const PUB = 65, WRAP = 60;
  // One text that only the given people can open: who wrote it, the key wrapped once per person, then the content.
  async function sealFor(pubs, where, value) {
    const raw = random(32), list = [...new Set([rec.pub, ...pubs])], parts = [Uint8Array.of(list.length), un64(rec.pub)];
    for (const p of list) parts.push(await tagOf(p), await shut(await pairKey(p), raw, where));
    return 'v1.' + url64(join(...parts, await shut(await aes(raw), padded(value, 32), where)));
  }
  async function openFor(text, where) {
    if (!rec || !String(text).startsWith('v1.')) return null;
    try {
      const u = un64(text.slice(3)), n = u[0], from = url64(u.slice(1, 1 + PUB)), tag = await tagOf(rec.pub); let p = 1 + PUB, raw = null;
      for (let i = 0; i < n; i++, p += 4 + WRAP) if (!raw && same(u.subarray(p, p + 4), tag)) raw = await undo(await pairKey(from), u.slice(p + 4, p + 4 + WRAP), where).catch(() => null);
      return raw && parse(await undo(await aes(raw), u.slice(p), where));
    } catch (_) { return null; }
  }

  /* ---------- deleting an account: everything in every vLin Labs app, then the sign-in itself ---------- */
  const rowsOf = async (parent, collection, field, op, value) => (await call('POST', `${parent ? at(parent) : DOCS}:runQuery`, { structuredQuery: { from: [{ collectionId: collection }], ...(field ? { where: { fieldFilter: { field: { fieldPath: field }, op, value: { stringValue: value } } } } : {}) } })).filter(r => r.document).map(r => ({ path: r.document.name.slice(ROOT.length + 1), f: r.document.fields || {} }));
  async function wipeAll(say) {
    const { uid, email } = user, missed = [];
    const go = async fn => { try { return await fn(); } catch (e) { if (e.code !== 403 && e.code !== 404) { missed.push(e.code); } return null; } };
    const del = path => go(() => call('DELETE', at(path)));
    const drop = async (...q) => { for (const d of await go(() => rowsOf(...q)) || []) await del(d.path); };
    say(L('Deleting your messages…', '正在刪除你的訊息……'));
    for (const c of await go(() => rowsOf('apps/say', 'chats', 'members', 'ARRAY_CONTAINS', uid)) || []) { if (c.f.state?.stringValue === 'on') await drop(c.path, 'messages', 'from', 'EQUAL', uid); await del(c.path); }
    for (const g of await go(() => rowsOf('apps/say', 'groups', 'members', 'ARRAY_CONTAINS', uid)) || []) {
      await drop(g.path, 'messages', 'from', 'EQUAL', uid);
      const rest = g.f.members.arrayValue.values.filter(v => v.stringValue !== uid);
      if (rest.length) await go(() => call('PATCH', `${at(g.path)}?updateMask.fieldPaths=members&updateMask.fieldPaths=by`, { fields: { members: { arrayValue: { values: rest } }, by: g.f.by.stringValue === uid ? rest[0] : g.f.by } })); else await del(g.path);
    }
    for (const p of ['people/' + uid, 'emails/' + email, 'users/' + uid]) await del('apps/say/' + p);
    say(L('Deleting your prayers…', '正在刪除你的禱告……'));
    const friends = (await go(() => rowsOf('', 'friendships', 'members', 'ARRAY_CONTAINS', uid)) || []).map(d => ({ path: d.path, id: d.f.members.arrayValue.values.map(v => v.stringValue).find(m => m !== uid) }));
    const others = [...await go(() => rowsOf('', 'circle_prayers', 'to', 'ARRAY_CONTAINS', uid)) || []];
    for (const f of friends) others.push(...await go(() => rowsOf('', 'prayers', 'authorUid', 'EQUAL', f.id)) || []);
    for (const p of others) { // Your encouragements on friends' prayers, one at a time as the rules ask.
      let list = p.f.comments?.arrayValue?.values || [];
      for (const c of list.filter(c => c.mapValue?.fields?.authorUid?.stringValue === uid)) { list = list.filter(x => x !== c); await go(() => call('PATCH', `${at(p.path)}?updateMask.fieldPaths=comments`, { fields: { comments: { arrayValue: { values: list } } } })); }
    }
    await drop('', 'prayers', 'authorUid', 'EQUAL', uid); await drop('', 'circle_prayers', 'authorUid', 'EQUAL', uid);
    for (const l of await go(() => rowsOf('', 'prayer_links', 'owner', 'EQUAL', uid)) || []) { await drop(l.path, 'prayed'); await del(l.path); }
    for (const f of ['fromUid', 'toUid']) await drop('', 'friend_requests', f, 'EQUAL', uid);
    for (const f of friends) await del(f.path);
    say(L('Deleting your notes and progress…', '正在刪除你的筆記和進度……'));
    for (const c of ['notify_devices', 'notify_outbox', 'private_prayers']) await drop('users/' + uid, c);
    await drop('apps/write/users/' + uid, 'items');
    for (const p of ['emails_public/' + email, 'users_public/' + uid, 'users/' + uid, 'apps/firstindex/users/' + uid]) await del(p);
    if (missed.length) throw Error('missed');
    await del(vaultPath() + 'pair'); await del(vaultPath() + 'key'); if (missed.length) throw Error('missed');
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:delete?key=${API_KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: await user.token() }) });
    if (!r.ok) throw Error('account');
  }
  async function clearDevice() {
    const ours = /^(say|altar|cedar|lambfold|write|deeper|fi|firstindex|brief|vlin)[._:]|^brief$/i;
    try { for (const k of Object.keys(localStorage)) if (ours.test(k)) localStorage.removeItem(k); } catch {}
    let names = ['write', 'vlin-lock']; try { names.push(...(await indexedDB.databases()).map(d => d.name).filter(n => /^(firestore\/|firebase)/.test(n))); } catch { names.push('firebaseLocalStorageDb'); }
    await Promise.all(names.map(n => new Promise(ok => { const r = indexedDB.deleteDatabase(n); r.onsuccess = r.onerror = r.onblocked = ok; })));
  }
  const recent = async () => { try { return Date.now() / 1000 - JSON.parse(new TextDecoder().decode(un64((await user.token()).split('.')[1]))).auth_time < 240; } catch { return false; } };

  /* ---------- sheets ---------- */
  let dlg = null;
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter(Boolean)); return e; };
  const p = text => h('p', { className: 'sub', textContent: text });
  const btn = (text, onclick, cls = '') => h('button', { type: 'button', className: 'btn wide ' + cls, textContent: text, onclick });
  function sheet(name, ...kids) {
    if (!dlg) {
      document.head.append(h('style', { textContent: '.vlock{z-index:99}.vlock .in>*+*{margin-top:12px}.vlock .in .btn{margin:10px 0 0}.vlock .code{font:600 1.15rem/1.7 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.04em;text-align:center;background:var(--soft);border-radius:16px;padding:14px calc(50% - 8.6ch);user-select:all;-webkit-user-select:all}.vlock .btn.stop{background:var(--danger,var(--down,#b3261e));color:#fff}:root[data-theme=dark] .vlock .btn.stop{color:#2A0806}.vlock .btn.go{background:var(--accent,var(--main));color:var(--on-accent,var(--on,#fff))}.vlock .err{color:var(--danger,var(--down))}.vlock .err:empty{display:none}.vlock input{display:block;width:100%;min-height:50px;margin-top:6px;padding:0 14px;border:0;border-radius:16px;background:var(--card,var(--soft));color:inherit;font-size:16px}' }));
      dlg = h('dialog', { className: 'vlock' }); document.body.append(dlg);
      dlg.addEventListener('click', e => { e.stopPropagation(); if (e.target === dlg && !dlg.dataset.busy) dlg.close(); });
      dlg.addEventListener('cancel', e => { if (dlg.dataset.busy) e.preventDefault(); });
    }
    const x = h('button', { type: 'button', className: 'round', onclick: () => dlg.close() }); x.setAttribute('aria-label', L('Close', '關閉')); x.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    dlg.replaceChildren(h('div', { className: 'sheethead' }, h('h2', { textContent: name }), x), h('div', { className: 'sheetbody' }, h('div', { className: 'in' }, ...kids))); dlg.setAttribute('aria-label', name);
    if (!dlg.open) dlg.showModal();
  }
  const err = () => { const e = h('p', { className: 'err' }); e.setAttribute('role', 'alert'); return e; };
  const failed = () => navigator.onLine ? L('That did not work. Please try again.', '沒有成功，請再試一次。') : L('Connect to the internet, then try again.', '請連上網路後再試一次。');
  function save(code) {
    const text = `${L('vLin Labs recovery code', 'vLin Labs 復原碼')}\n\n${pretty(code)}\n\n${user?.email || ''}\n\n${L('This code opens your private content on a new device. Keep it somewhere safe and don’t share it. vLin Labs can’t see it or reset it.', '這組復原碼可以在新裝置上打開你的私人內容。請妥善保管，不要分享。vLin Labs 看不到，也無法重設。')}\n`;
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'vLin Labs recovery code.txt' }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
  }
  const codeKids = code => { const c = btn(L('Copy code', '複製復原碼'), async () => { try { await navigator.clipboard.writeText(pretty(code)); c.textContent = L('Copied', '已複製'); } catch { c.textContent = L('Copying is blocked here', '這裡無法複製'); } }); return [h('p', { className: 'code', textContent: pretty(code) }), c, btn(L('Save as a file', '存成檔案'), () => save(code))]; };
  const showCode = () => sheet(L('Recovery code', '復原碼'), p(L('You need this to open your private content on another device. It works in all vLin Labs apps. Don’t share it.', '在其他裝置上打開私人內容時需要這組碼，所有 vLin Labs 應用都通用。請不要分享。')), ...codeKids(rec.code), p(L('If you lose this code and all your devices, nobody can recover your content.', '如果遺失這組碼，也沒有任何已登入的裝置，就沒有人能找回你的內容。')));

  // For people who keep their own code: go back to opening with sign-in alone.
  const endCode = async code => { await putDoc(vaultPath() + 'key', { auto: code }, 'currentDocument.exists=true'); await check(); };
  function stopCode() {
    const e = err(), go = btn(L('Stop using a code', '不再使用復原碼'), async () => {
      go.disabled = true; e.textContent = '';
      try { await endCode(rec.code); dlg.close(); } catch (_) { e.textContent = failed(); go.disabled = false; }
    }, 'primary go');
    sheet(L('Stop using a recovery code?', '不再使用復原碼？'), p(L('Your content will open when you sign in, in every vLin Labs app. No code needed.', '之後只要登入，所有 vLin Labs 應用都能直接打開你的內容，不需要復原碼。')), p(L('To do that, your key is kept in your account with us instead of only with you.', '為此，你的鑰匙會改為保存在我們這裡的帳號中，而不是只在你手上。')), e, go, btn(L('Keep using my code', '繼續使用復原碼'), () => dlg.close()));
  }
  function enterCode() {
    const e = err(), input = h('input', { type: 'text', autocomplete: 'off', spellcheck: false, required: true, placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX-XXXX' });
    input.setAttribute('autocapitalize', 'characters');
    const go = h('button', { type: 'submit', className: 'btn primary wide go', textContent: L('Open my content', '打開我的內容') });
    const form = h('form', { onsubmit: async ev => {
      ev.preventDefault(); ev.stopPropagation(); go.disabled = true; e.textContent = '';
      try {
        if (!vault) throw Error('vault');
        const ok = await undo(await fromCode(input.value, user.uid), vault.key, label(user.uid, vault.kid)).catch(() => null);
        if (!ok) e.textContent = L('That code doesn’t match. Check it and try again.', '復原碼不正確，請檢查後再試一次。');
        else {
          const code = tidy(input.value); await unlock({ uid: user.uid, app: APP, kid: vault.kid, code });
          await endCode(code).catch(() => {}); dlg.close(); // As the sheet says, this is the last time. If it can't be saved now, the offer below comes up later.
        }
      } catch (_) { e.textContent = failed(); }
      go.disabled = false;
    } }, h('label', { className: 'field' }, L('Recovery code', '復原碼'), input), e, go);
    sheet(L('Enter your code one last time', '最後一次輸入復原碼'), p(L('You saved a recovery code on January 2. Enter it once more and no vLin Labs app will ask again. From then on, signing in is enough, because your key is kept in your account with us.', '你在 1 月 2 日存了一組復原碼。再輸入一次，之後 vLin Labs 應用都不會再問。從此只要登入就能打開，因為你的鑰匙會保存在我們這裡的帳號中。')),
      p(L('To find it, look for a file named “vLin Labs recovery code”, or open an app where your content still shows, go to Me and tap Recovery code.', '找不到的話，請搜尋名為「vLin Labs recovery code」的檔案，或打開還能看到內容的應用，到「我的」點「復原碼」。')), form,
      h('button', { type: 'button', className: 'link', style: 'display:block;margin:6px auto 0', textContent: L('I lost my code', '我遺失了復原碼'), onclick: lost }));
  }
  const lost = () => sheet(L('Lost your code?', '遺失復原碼？'), p(L('If any vLin Labs app still opens your content on one of your devices, your code is there under Me.', '如果你有任何裝置還能打開內容，在那裡的「我的」就能看到復原碼。')),
    p(L('If not, nobody can open what was locked, including us. You can start over. Notes, messages, prayers and progress locked with the old code can’t be opened again in any vLin Labs app, unless a device still has its own copy.', '如果沒有，就沒有人能打開已上鎖的內容，包括我們。你可以重新開始。用舊碼上鎖的筆記、訊息、禱告和進度，在所有 vLin Labs 應用裡都無法再打開，除非裝置上還有副本。')),
    btn(L('Start over', '重新開始'), async e => { const b = e.currentTarget; b.disabled = true; try { await begin(vault.time); dlg.close(); } catch (_) { b.disabled = false; b.textContent = failed(); } }, 'stop'), btn(L('Go back', '返回'), enterCode));
  function remove() {
    const e = err(), status = p('');
    const go = btn(L('Delete everything', '全部刪除'), async () => {
      if (!await recent()) { e.textContent = L('For your safety, sign out and sign in again first. Then come back here within a few minutes.', '為了安全，請先登出再重新登入，並在幾分鐘內回到這裡。'); return; }
      go.disabled = stay.disabled = true; dlg.dataset.busy = '1'; e.textContent = ''; api.onleave?.();
      try { await wipeAll(t => { status.textContent = t; }); await clearDevice(); location.replace(location.pathname); }
      catch (_) { delete dlg.dataset.busy; status.textContent = ''; e.textContent = L('Some things could not be deleted yet, so your account is still here. Check your connection and try again.', '有些內容還沒刪除，所以帳號仍在。請檢查網路後再試一次。'); go.disabled = stay.disabled = false; }
    }, 'stop'), stay = btn(L('Keep my account', '保留我的帳號'), () => dlg.close());
    sheet(L('Delete your account?', '刪除你的帳號？'), p(L('This deletes your account and everything in it from every vLin Labs app: notes, messages you sent, prayers, encouragements, friends, progress and lists. It can’t be undone.', '這會從所有 vLin Labs 應用刪除你的帳號和全部內容：筆記、你傳送的訊息、禱告、鼓勵、朋友、進度和清單。無法復原。')), status, e, go, stay);
  }
  // Asks once per visit, and never over something the person is doing.
  const askedFor = new Set();
  function ask() {
    const now = state, key = user?.uid + now; if (QUIET || askedFor.has(key)) return; askedFor.add(key);
    const go = () => { if (state !== now || !user) return; if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return setTimeout(go, 1500); api.ask(); };
    setTimeout(go, 700);
  }
  // Someone who still has a code is offered a way out once on each device, so they don't have to look for it.
  function offer() {
    if (!api.strict) return;
    const { kid } = rec, seen = () => { try { return localStorage.getItem('vlin_code_offer') === kid; } catch { return true; } };
    const go = () => {
      if (!api.strict || rec.kid !== kid || seen()) return;
      if (document.querySelector('dialog[open]') || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return setTimeout(go, 1500);
      try { localStorage.setItem('vlin_code_offer', kid); } catch {} stopCode();
    };
    setTimeout(go, 1500);
  }
  document.addEventListener('click', e => { const b = e.target.closest?.('[data-vlock]'); if (!b) return; e.preventDefault(); ({ ask: api.ask, code: () => rec && showCode(), stop: () => rec && stopCode(), remove, retry: check })[b.dataset.vlock]?.(); });

  const api = window.VLock = {
    onchange: null, onleave: null,
    get state() { return state; }, get isOpen() { return state === 'open'; }, get kid() { return rec?.kid || ''; }, get pub() { return rec?.pub || ''; },
    // Call when someone signs in or out: { uid, email, name, verified, token() } or null.
    user(next) {
      const last = user?.uid || (() => { try { return localStorage.getItem('vlin_lock_uid'); } catch { return null; } })();
      if (next && user?.uid === next.uid) { const grew = next.verified && !user.verified; user = next; if (grew && rec) publish().catch(() => {}); return check(); }
      turn++; checking = null; user = next; rec = vault = null; pairs.clear(); asked.clear(); state = 'off';
      if (dlg?.open && !dlg.dataset.busy) dlg.close();
      try { next ? localStorage.setItem('vlin_lock_uid', next.uid) : localStorage.removeItem('vlin_lock_uid'); } catch {}
      if (!next) { if (last) { try { localStorage.removeItem(PUBS); } catch {} return found(last).then(l => Promise.all(l.filter(r => (r.app === 'write') === (APP === 'write')).map(r => store('readwrite', s => s.delete([r.uid, r.app])).catch(() => {})))); } return Promise.resolve(); }
      user.email = (user.email || '').toLowerCase(); return check();
    },
    check, pubOf, sealFor, openFor,
    // True for someone who keeps their own code. Their shared content stays locked too.
    get strict() { return Boolean(rec && !rec.auto); },
    ask() { if (state === 'locked') enterCode(); else if (state === 'offline' || state === 'error') check(); },
    // For one person's own content.
    seal: async (where, value, to = 256) => shut(rec.key, padded(value, to), `${rec.uid}/${where}`),
    unseal: async (where, bytes) => parse(await undo(rec.key, bytes, `${rec.uid}/${where}`)),
    // The same hidden name every time for the same path, so an entry can be replaced without showing what it is.
    hide: async path => url64(new Uint8Array(await S.sign('HMAC', rec.mac, utf.encode(path))).slice(0, 15)),
    // One record per app: { v, kid, e }. Gives back what it holds, null if only a lost code could open it, or the record itself if it was never locked.
    async pack(where, value, Bytes) { return { v: 1, kid: rec.kid, e: Bytes.fromUint8Array(await shut(rec.key, padded(value, 1024), `${rec.uid}/${where}`)) }; },
    async unpack(where, f) {
      if (!f?.e) return f ?? null;
      if (f.kid !== rec?.kid) { await check(); if (!rec || state !== 'open') throw Object.assign(Error('locked'), { code: 'locked' }); if (f.kid !== rec.kid) return null; }
      return api.unseal(where, f.e.toUint8Array());
    },
    // A key for one shared thing, such as a prayer, and ways to hand it to a friend.
    newKey: () => url64(random(32)),
    shut: async (key, where, value, to = 32) => 'v1.' + url64(await shut(await aes(un64(key)), padded(value, to), where)),
    open: async (key, where, text) => { try { return parse(await undo(await aes(un64(key)), un64(text.slice(3)), where)); } catch { return null; } },
    give: async (pub, key, where) => url64(join(await tagOf(pub), await shut(await pairKey(pub), un64(key), where))),
    take: async (from, text, where) => { try { const u = un64(text); return same(u.subarray(0, 4), await tagOf(rec.pub)) ? url64(await undo(await pairKey(from), u.slice(4), where)) : null; } catch { return null; } },
    fits: async (pub, text) => same(un64(text).subarray(0, 4), await tagOf(pub)),
    // Asks before signing out, because the code is needed to come back. Resolves to whether to go on.
    leave(extra = '') {
      if ((!rec || rec.auto) && !extra) return Promise.resolve(true);
      return new Promise(ok => {
        let yes = false; const code = rec && !rec.auto ? rec.code : '';
        sheet(L('Sign out?', '要登出嗎？'), extra && p(extra), code && p(L('You’ll need your recovery code to open your private content here again.', '再次登入後，需要復原碼才能打開你的私人內容。')), code && h('p', { className: 'code', textContent: pretty(code) }), code && btn(L('Save as a file', '存成檔案'), () => save(code)), btn(L('Sign out', '登出'), () => { yes = true; dlg.close(); }, 'stop'));
        dlg.addEventListener('close', () => ok(yes), { once: true });
      });
    },
    status: () => ({ locked: L('Enter your recovery code to sync on this device.', '請輸入復原碼，才能在這部裝置上同步。'), offline: L('Waiting for a connection. Your changes are safe on this device.', '正在等待網路連線。你的變更已存在這部裝置上。'), error: L('Sync is paused. Your changes are safe on this device.', '同步已暫停。你的變更已存在這部裝置上。') })[state] || '',
    done: () => L('Synced to your account', '已同步到你的帳號'),
    // Buttons for the Account card, as HTML.
    html: () => state === 'locked' ? `<button type="button" class="btn primary main wide" data-vlock="ask">${L('Enter recovery code', '輸入復原碼')}</button>` : state === 'open' && !rec.auto ? `<button type="button" class="btn wide" data-vlock="code">${L('Recovery code', '復原碼')}</button><button type="button" class="btn wide" data-vlock="stop">${L('Stop using a recovery code', '不再使用復原碼')}</button>` : '',
    removeHtml: () => `<button type="button" class="btn danger wide" data-vlock="remove">${L('Delete my account', '刪除我的帳號')}</button>`,
    privacyHtml: () => `<a class="btn wide" href="privacy.html">${L('Privacy policy', '隱私權政策')}</a>`,
    // Shown in place of an app's content while it can't be opened.
    gate: () => `<section class="card stack vgate"><b>${state === 'locked' ? L('Your content is locked', '你的內容已上鎖') : state === 'checking' || state === 'off' ? L('Opening…', '正在開啟……') : L('Can’t reach your account', '無法連上你的帳號')}</b><p class="sub">${state === 'locked' ? L('Enter your recovery code to open it on this device.', '請輸入復原碼，在這部裝置上打開。') : state === 'checking' || state === 'off' ? '' : L('Check your connection, then try again.', '請檢查網路連線後再試一次。')}</p>${state === 'locked' ? api.html() : state === 'checking' || state === 'off' ? '' : `<button type="button" class="btn primary wide" data-vlock="retry">${L('Try again', '再試一次')}</button>`}</section>`
  };
})();
