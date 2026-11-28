import type { PublicQuestion } from '@glitchquiz/shared';
import { LETTERS } from './labels.js';

export function answerText(question: PublicQuestion, value: number): string {
  if (question.type === 'truefalse') return value === 1 ? 'Вярно' : 'Невярно';
  if (question.type === 'number') return `${value.toLocaleString('bg-BG')}${question.unit ? ` ${question.unit}` : ''}`;
  return `${LETTERS[value]}: ${question.options?.[value] ?? ''}`;
}

interface Props {
  question: PublicQuestion;
  picked?: number;
  disabled?: boolean;
  onPick: (value: number) => void;
}

/** Choice / true-false buttons; after reveal (question.answer set) they show right and wrong. */
export function AnswerButtons({ question, picked, disabled, onPick }: Props) {
  const choices = question.type === 'truefalse'
    ? [{ value: 1, label: 'Вярно', letter: '' }, { value: 0, label: 'Невярно', letter: '' }]
    : (question.options ?? []).map((label, value) => ({ value, label, letter: LETTERS[value]! }));
  const revealed = question.answer !== undefined;
  return (
    <div className="answers">
      {choices.map(({ value, label, letter }) => {
        if (label === null) return <div key={value} className="btn" aria-hidden="true" style={{ visibility: 'hidden' }} />;
        const state = revealed ? (value === question.answer ? 'correct' : value === picked ? 'wrong' : '') : value === picked ? 'picked' : '';
        return (
          <button key={value} className={`btn ${state}`} disabled={disabled || revealed} aria-pressed={value === picked} onClick={() => onPick(value)}>
            {letter && <span className="letter">{letter}</span>}
            {label}
          </button>
        );
      })}
    </div>
  );
}
