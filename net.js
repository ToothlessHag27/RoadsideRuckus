// Online play. One small object per player is shared with everyone in the game, many times a second.
// Inside Claude it uses the page's live room. Hosted anywhere else (GitHub Pages) it uses PeerJS, browser to browser.
const inClaude = !!window.claude?.use;
const roomP = inClaude ? window.claude.use('room').catch(() => null) : null;
const PEERJS = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
export const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPRSTUVWXYZ'[Math.floor(Math.random() * 22)]).join('');

async function viaRoom(code) {
  const room = await Promise.race([roomP, new Promise(r => setTimeout(r, 15000, null))]);
  if (!room) throw Error('Online play needs everyone signed in to Claude and invited to this page.');
  const g = await room.join('rr-' + code.toLowerCase());
  return {
    get id() { return g.peers().find(p => p.sameTab)?.peer; },
    peers: () => g.peers().filter(p => p.kind === 'viewer' && p.presence.s).map(p => ({ id: p.peer, d: p.presence.s, me: p.sameTab })),
    set: s => { g.presence({ s }).catch(() => { }); }, leave: () => { g.leave().catch(() => { }); }
  };
}
function script(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => no(Error('Could not load the connection library. Check the internet connection.')); document.head.append(s); }); }
async function viaPeer(code, host) {
  if (!window.Peer) await script(PEERJS);
  const all = new Map(), conns = new Set(), hid = 'roadside-ruckus-' + code.toLowerCase(), opt = window.RR_PEER || {};
  const peer = host ? new window.Peer(hid, opt) : new window.Peer(opt); let mine = null, dead = false;
  await new Promise((ok, no) => { const t = setTimeout(() => no(Error('The connection service did not answer. Try again.')), 12000); peer.on('open', () => { clearTimeout(t); ok(); }); peer.on('error', e => { clearTimeout(t); no(Error(e.type === 'unavailable-id' ? 'That code is in use. Try again.' : 'Could not connect. Try again.')); }); });
  const send = (c, m) => { if (c.open && (c.dataChannel?.bufferedAmount || 0) < 65536) c.send(m); };
  if (host) peer.on('connection', c => { conns.add(c); c.on('data', d => all.set(c.peer, d)); c.on('close', () => { all.delete(c.peer); conns.delete(c); }); c.on('iceStateChanged', s => { if (s === 'disconnected' || s === 'failed') c.close(); }); });
  else await new Promise((ok, no) => { const c = peer.connect(hid, { serialization: 'json' }); conns.add(c); const t = setTimeout(() => no(Error('No game found with that code.')), 12000); peer.on('error', () => { clearTimeout(t); no(Error('No game found with that code.')); }); c.on('open', () => { clearTimeout(t); ok(); }); c.on('data', m => { all.clear(); for (const k in m) if (k !== peer.id) all.set(k, m[k]); }); c.on('close', () => { dead = true; all.clear(); }); });
  return {
    id: peer.id, peers: () => [...all].map(([id, d]) => ({ id, d, me: false })).concat(mine ? [{ id: peer.id, d: mine, me: true }] : []),
    set: s => { mine = s; if (host) { const m = { [peer.id]: s }; for (const [k, v] of all) m[k] = v; conns.forEach(c => send(c, m)); } else if (!dead) conns.forEach(c => send(c, s)); }, leave: () => peer.destroy()
  };
}
// Two tabs of one browser, for testing without the internet: add #local to the address.
async function viaTabs(code) {
  const bc = new BroadcastChannel('rr-' + code), all = new Map(), id = Math.random().toString(36).slice(2); let mine;
  bc.onmessage = e => { if (e.data.bye) all.delete(e.data.id); else all.set(e.data.id, { d: e.data.s, t: Date.now() }); };
  return { id, peers: () => [...all].filter(([, v]) => Date.now() - v.t < 8000).map(([k, v]) => ({ id: k, d: v.d, me: false })).concat(mine ? [{ id, d: mine, me: true }] : []), set: s => { mine = s; bc.postMessage({ id, s: JSON.parse(JSON.stringify(s)) }); }, leave: () => { bc.postMessage({ id, bye: 1 }); bc.close(); } };
}
export const connect = (code, host) => location.hash === '#local' ? viaTabs(code) : inClaude ? viaRoom(code) : viaPeer(code, host);
export { inClaude };
