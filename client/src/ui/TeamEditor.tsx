import type { PublicView } from '@glitchquiz/shared';

type Teams = { name: string; playerIds: string[] }[];

/** Two teams; tapping a player moves them to the other team. */
export function TeamEditor({ view, disabled, onChange }: { view: PublicView; disabled: boolean; onChange: (teams: Teams) => void }) {
  const players = view.players.filter((p) => !p.waiting);
  const current: Teams = view.teams.length === 2
    ? view.teams.map((t) => ({ name: t.name, playerIds: t.playerIds.filter((id) => players.some((p) => p.id === id)) }))
    : [{ name: 'Отбор 1', playerIds: players.slice(0, Math.ceil(players.length / 2)).map((p) => p.id) }, { name: 'Отбор 2', playerIds: players.slice(Math.ceil(players.length / 2)).map((p) => p.id) }];
  // Players who joined after teams were set go to the smaller team.
  for (const p of players) {
    if (!current.some((t) => t.playerIds.includes(p.id))) current.sort((a, b) => a.playerIds.length - b.playerIds.length)[0]!.playerIds.push(p.id);
  }
  const move = (id: string) => {
    const next = current.map((t) => ({ ...t, playerIds: t.playerIds.filter((x) => x !== id) }));
    const from = current.findIndex((t) => t.playerIds.includes(id));
    next[from === 0 ? 1 : 0]!.playerIds.push(id);
    onChange(next);
  };
  const rename = (index: number, name: string) => onChange(current.map((t, i) => (i === index ? { ...t, name } : t)));
  return (
    <section className="tabs" aria-label="Отбори">
      {current.map((team, index) => (
        <div key={index} className="field">
          <input aria-label={`Име на отбор ${index + 1}`} defaultValue={team.name} maxLength={20} disabled={disabled} onBlur={(e) => e.target.value !== team.name && rename(index, e.target.value)} />
          {team.playerIds.map((id) => (
            <button key={id} className="chip" disabled={disabled} onClick={() => move(id)}>{players.find((p) => p.id === id)?.name}</button>
          ))}
        </div>
      ))}
      {!disabled && <p className="muted small" style={{ gridColumn: '1 / -1' }}>Докосни играч, за да го преместиш.</p>}
    </section>
  );
}
