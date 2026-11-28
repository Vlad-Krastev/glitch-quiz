import type { PublicView } from '@glitchquiz/shared';

/** Players with online dots and evening wins; optional per-player points for in-game tables. */
export function Standings({ view, points, onRemove }: { view: PublicView; points?: Record<string, number>; onRemove?: (playerId: string) => void }) {
  const players = points ? [...view.players].sort((a, b) => (points[b.id] ?? 0) - (points[a.id] ?? 0)) : view.players;
  return (
    <ul className="people">
      {players.map((p) => (
        <li key={p.id}>
          <span className={`dot ${p.connected ? '' : 'off'}`} aria-label={p.connected ? 'на линия' : 'няма връзка'} />
          <span>
            {p.name}{p.id === view.hostId ? ' (домакин)' : ''}{p.waiting ? ' · следващата игра' : ''}
            {!p.connected && <span className="muted small"> · няма връзка</span>}
          </span>
          <span className="spacer" />
          {onRemove && !p.connected && p.id !== view.me?.id && (
            <button className="chip" aria-label={`Премахни ${p.name}`} onClick={() => onRemove(p.id)}>✕</button>
          )}
          {points ? <span className="points">{points[p.id] ?? 0}</span> : p.wins > 0 && <span>{'🏆'.repeat(Math.min(p.wins, 5))}{p.wins > 5 ? ` ×${p.wins}` : ''}</span>}
        </li>
      ))}
    </ul>
  );
}
