const STATUS = {
  live: ['bg-green-400', 'Connected'],
  connecting: ['bg-amber-400', 'Connecting…'],
  reconnecting: ['bg-amber-400', 'Reconnecting…'],
  offline: ['bg-red-500', 'Offline'],
};

export default function Header({ status, user, onLogout }) {
  const [dot, label] = STATUS[status];
  return (
    <header className="sticky top-0 z-20 border-b border-[#22304f] bg-[#0a1224]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <a href="#/" className="flex items-center gap-2 text-lg font-extrabold">
          <img src="/favicon.svg" alt="" className="size-8" />
          <span>Krikbuzz <span className="text-green-400">Live</span></span>
        </a>
        <div className="flex items-center gap-3 text-sm">
          <span role="status" className="flex items-center gap-2 text-slate-300">
            <span aria-hidden="true" className={`size-2.5 rounded-full ${dot}`} />{label}
          </span>
          {user ? (
            <>
              <span className="hidden max-w-32 truncate text-slate-300 sm:inline">{user.name}</span>
              <button onClick={onLogout} className="cursor-pointer text-green-400 underline">Log out</button>
            </>
          ) : (
            <a href="#/login" className="btn !py-1.5">Log in</a>
          )}
        </div>
      </div>
    </header>
  );
}
