import { describe, expect, it } from 'vitest';

import { studyStreak } from './study-calendar';

function streak(...answers: number[]) {
  const values = Array<number>(30 - answers.length)
    .fill(0)
    .concat(answers);
  return studyStreak(
    values.map((count, index) => ({
      date: `2026-11-${String(index + 1).padStart(2, '0')}`,
      answers: count,
    })),
  );
}

describe('study streaks in the current report', () => {
  it('counts days, including the first answer, and keeps the best completed run', () => {
    expect(streak()).toMatchObject({ length: 0, active: 0, best: 0, goal: 3 });
    expect(streak(2, 1, 8, 0, 1)).toMatchObject({
      length: 1,
      best: 3,
      active: 4,
      studiedToday: true,
    });
  });
  it('retains yesterday through an unfinished day, including after Undo', () => {
    expect(streak(1, 3, 0)).toMatchObject({ length: 2, goal: 3, studiedToday: false });
    expect(streak(1, 3, 0, 0)).toMatchObject({ length: 0, best: 2 });
  });
  it('celebrates a milestone for the day it was reached', () => {
    expect(streak(1, 3, 1)).toMatchObject({ length: 3, goal: 3 });
    expect(streak(1, 3, 1, 0)).toMatchObject({ length: 3, goal: 7 });
    expect(streak(1, 3, 1, 1)).toMatchObject({ length: 4, goal: 7 });
  });
  it('does not imply an all-time length when the whole window was active', () => {
    const run = Array<number>(29).fill(1);
    expect(streak(...run, 0)).toMatchObject({ length: 29, atWindowEdge: true });
    expect(streak(...run, 1)).toMatchObject({ length: 30, goal: 30, atWindowEdge: true });
    expect(streak(0, ...run)).toMatchObject({ length: 29, atWindowEdge: false });
  });
});
