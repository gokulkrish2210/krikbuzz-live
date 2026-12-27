import { useEffect, useState } from 'react';
import { api, store } from './lib/api.js';
import { useLiveMatch } from './lib/useLiveMatch.js';
import Header from './components/Header.jsx';
import Scoreboard from './components/Scoreboard.jsx';
import Stats from './components/Stats.jsx';
import Commentary from './components/Commentary.jsx';
import Predictions from './components/Predictions.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import Chat from './components/Chat.jsx';
import AskPanel from './components/AskPanel.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import AuthPage from './pages/AuthPage.jsx';

const TABS = [['score', '🏏', 'Score'], ['commentary', '📝', 'Balls'], ['predict', '🎯', 'Predict'], ['chat', '💬', 'Chat'], ['ask', '✦', 'Ask']];

export default function App() {
  const [route, setRoute] = useState(location.hash);
  const [tab, setTab] = useState('score');
  const [session, setSession] = useState(() => store.get('kb:session'));
  const live = useLiveMatch();
  const { match } = live;
  const user = session?.user;
  const token = session?.token;

  useEffect(() => {
    const onHash = () => setRoute(location.hash);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const logout = () => { store.remove('kb:session'); setSession(null); };
  // Check the saved token is still valid.
  useEffect(() => {
    if (token) api('/api/auth/me', { token }).catch((e) => e.status === 401 && logout());
  }, [token]);

  const login = (data) => { store.set('kb:session', data); setSession(data); };
  // On phones show one section at a time; from tablet width show everything.
  const show = (name) => (tab === name ? 'block' : 'hidden md:block');

  return (
    <div className="min-h-screen pb-20 md:pb-6">
      <a href="#content" onClick={(e) => { e.preventDefault(); document.getElementById('content')?.focus(); }}
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2 focus:text-black">Skip to content</a>
      <Header status={live.status} user={user} onLogout={logout} />
      {route === '#/login' || route === '#/signup' ? <AuthPage key={route} mode={route.slice(2)} onAuth={login} /> : (
        <main id="content" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-4">
          {(live.status === 'offline' || live.status === 'reconnecting') && (
            <p role="alert" className="mb-3 rounded-xl bg-amber-400 p-3 text-sm font-medium text-black">
              {live.status === 'offline' ? 'You are offline.' : 'Connection lost. Reconnecting…'} Showing the last saved score.
            </p>
          )}
          {live.error && <p role="alert" className="mb-3 rounded-xl border border-red-400 p-3 text-sm">{live.error}{' '}
            <button className="cursor-pointer underline" onClick={live.refresh}>Try again</button></p>}
          {!match ? (
            !live.error && <p role="status" className="card animate-pulse">Loading the match… (a sleeping server can take a moment)</p>
          ) : (
            <div className="grid items-start gap-4 md:grid-cols-2 lg:grid-cols-[1.1fr_1.2fr_1fr]">
              <div className="space-y-4">
                <div className={show('score')}><Scoreboard match={match} balls={live.balls} /></div>
                {user?.role === 'admin' && <div className={show('score')}><AdminPanel matchId={match.id} token={token} /></div>}
                <div className={show('score')}><Stats match={match} /></div>
              </div>
              <div className="space-y-4">
                <div className={show('commentary')}><Commentary balls={live.balls} /></div>
                <div className={show('ask')}><AskPanel matchId={match.id} /></div>
                <div className={show('chat')}><Chat matchId={match.id} messages={live.messages} token={token} onSent={live.addMessage} /></div>
              </div>
              <div className="space-y-4 md:col-span-2 lg:col-span-1">
                <div className={show('predict')}><Predictions match={match} user={user} token={token} /></div>
                <div className={show('predict')}><Leaderboard rows={live.leaderboard} user={user} /></div>
              </div>
            </div>
          )}
          <nav aria-label="Sections" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#22304f] bg-[#0a1224] md:hidden">
            {TABS.map(([id, icon, name]) => (
              <button key={id} onClick={() => { setTab(id); window.scrollTo(0, 0); }} aria-current={tab === id ? 'page' : undefined}
                className="cursor-pointer py-2 text-xs text-slate-300 aria-[current=page]:text-green-400">
                <span aria-hidden="true" className="block text-lg">{icon}</span>{name}
              </button>
            ))}
          </nav>
        </main>
      )}
    </div>
  );
}
