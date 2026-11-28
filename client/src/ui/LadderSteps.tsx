import { LADDER_AMOUNTS, SAFE_INDEXES, formatEuro } from '@glitchquiz/shared';

export function LadderSteps({ index }: { index: number }) {
  return (
    <ol className="ladder" aria-label="Стълбица">
      {LADDER_AMOUNTS.map((amount, i) => (
        <li key={amount} className={[SAFE_INDEXES.includes(i) ? 'safe' : '', i < index ? 'done' : '', i === index ? 'current' : ''].join(' ')} aria-current={i === index ? 'step' : undefined}>
          <span>{i + 1}</span>
          <span>{formatEuro(amount)}</span>
        </li>
      ))}
    </ol>
  );
}
