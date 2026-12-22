import type { Category, Mode } from '@glitchquiz/shared';

export const CATEGORY_LABEL: Record<Category, string> = {
  general: 'Обща култура', history: 'История на България', movies: 'Филми',
  music: 'Музика', geography: 'География', literature: 'Литература', party: 'Купон', it: 'IT и Google Cloud',
};

export const MODE_LABEL: Record<Mode, { title: string; emoji: string; hint: string }> = {
  all: { title: 'Всички наведнъж', emoji: '⚡', hint: 'Всеки отговаря на своя телефон' },
  teams: { title: 'Двойка срещу двойка', emoji: '👫', hint: 'Отборите решават заедно' },
  ladder: { title: 'Стани богат', emoji: '💰', hint: 'По ред, до €1 000 000' },
};

export const LETTERS = ['А', 'Б', 'В', 'Г'];
