// Loads match data over REST and keeps it fresh over one WebSocket.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, store, WS_URL } from './api.js';

const MATCH = 'demo';
const SEQ_KEY = `kb:seq:${MATCH}`;
const CACHE_KEY = `kb:snapshot:${MATCH}`;
const MAX_CATCH_UP = 2000; // after a very long absence, only replay the latest deliveries

export function useLiveMatch() {
  const [match, setMatch] = useState(() => store.get(CACHE_KEY)); // cached scorecard for offline
  const [leaderboard, setLeaderboard] = useState(null);
  const [messages, setMessages] = useState(null);
  const [liveBalls, setLiveBalls] = useState({});
  const [status, setStatus] = useState('connecting');
  const [error, setError] = useState('');
  const busy = useRef(false);
  const again = useRef(false);

  // Many balls can arrive together during replay; only one request runs at a time.
  const refresh = useCallback(async () => {
    if (busy.current) { again.current = true; return; }
    busy.current = true;
    try {
      do {
        again.current = false;
        const data = await api(`/api/matches/${MATCH}`);
        setMatch(data.match);
        store.set(CACHE_KEY, data.match);
        setError('');
      } while (again.current);
    } catch (e) {
      setError(e.message);
    } finally {
      busy.current = false;
    }
  }, []);

  const loadBoard = useCallback(() =>
    api(`/api/matches/${MATCH}/leaderboard`).then((d) => setLeaderboard(d.leaderboard)).catch(() => {}), []);
  const loadChat = useCallback(() =>
    api(`/api/matches/${MATCH}/chat`).then((d) => setMessages(d.messages)).catch(() => {}), []);
  const addMessage = useCallback((m) =>
    setMessages((list) => ((list || []).some((x) => x.id === m.id) ? list : [...(list || []), m].slice(-100))), []);

  useEffect(() => {
    let socket;
    let retryTimer;
    let pingTimer;
    let attempts = 0;
    let lastHeard = 0;
    let closedByUs = false;
    let lastSeq = store.get(SEQ_KEY);

    async function connect() {
      clearTimeout(retryTimer);
      if (lastSeq != null) {
        const head = await api(`/api/matches/${MATCH}`).then((d) => d.match.lastSeq).catch(() => null);
        if (head != null && head - lastSeq > MAX_CATCH_UP) lastSeq = head - MAX_CATCH_UP;
      }
      if (closedByUs) return;
      const since = lastSeq == null ? '' : `&since=${lastSeq}`;
      const ws = new WebSocket(`${WS_URL}/ws?matchId=${MATCH}${since}`);
      socket = ws;
      ws.onopen = () => { lastHeard = Date.now(); };
      ws.onmessage = (event) => {
        lastHeard = Date.now();
        const msg = JSON.parse(event.data);
        if (msg.type === 'ball') {
          if (lastSeq != null && msg.seq <= lastSeq) return;
          lastSeq = msg.seq;
          store.set(SEQ_KEY, lastSeq);
          setLiveBalls((all) => Object.fromEntries(Object.entries({ ...all, [msg.seq]: msg }).slice(-30)));
          refresh();
        } else if (msg.type === 'commentary') {
          setLiveBalls((all) => (all[msg.forSeq] ? { ...all, [msg.forSeq]: { ...all[msg.forSeq], ...msg, type: 'ball' } } : all));
          refresh();
        } else if (msg.type === 'ready') {
          attempts = 0;
          lastSeq = msg.lastSeq; // also repairs a stale value if the database was reset
          store.set(SEQ_KEY, lastSeq);
          setStatus('live');
          refresh(); loadBoard(); loadChat();
        } else if (msg.type === 'chat') addMessage(msg.message);
        else if (msg.type === 'leaderboard') loadBoard();
        else if (msg.type === 'refresh') refresh();
      };
      ws.onclose = () => {
        if (closedByUs || socket !== ws) return;
        setStatus(navigator.onLine ? 'reconnecting' : 'offline');
        // Exponential backoff with a little randomness: 1s, 2s, 4s ... max 30s.
        const delay = Math.min(1000 * 2 ** attempts, 30000) + Math.random() * 500;
        attempts += 1;
        retryTimer = setTimeout(connect, delay);
      };
    }

    pingTimer = setInterval(() => {
      if (socket?.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastHeard > 45000) socket.close(); // dead connection
      else socket.send('ping');
    }, 20000);

    const online = () => { attempts = 0; if (socket?.readyState === WebSocket.CLOSED) connect(); };
    const offline = () => { setStatus('offline'); socket?.close(); };
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    refresh(); loadBoard(); loadChat();
    connect();

    return () => {
      closedByUs = true;
      clearTimeout(retryTimer);
      clearInterval(pingTimer);
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
      socket?.close();
    };
  }, [refresh, loadBoard, loadChat, addMessage]);

  // Newest first, merged by seq so nothing shows twice.
  const merged = new Map((match?.recentBalls || []).map((b) => [b.seq, b]));
  for (const b of Object.values(liveBalls)) {
    if (b.inningsId === match?.innings.id) merged.set(b.seq, { ...merged.get(b.seq), ...b, commentary: b.commentary || merged.get(b.seq)?.commentary, commentarySource: b.commentarySource || merged.get(b.seq)?.commentarySource });
  }
  const balls = [...merged.values()].sort((a, b) => b.seq - a.seq).slice(0, 30);

  return { match, balls, leaderboard, messages, status, error, refresh, addMessage };
}
