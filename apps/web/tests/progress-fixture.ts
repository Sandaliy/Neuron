import type { Progress } from '@neuron/shared';

import type { Page } from '@playwright/test';

export async function useProgressFixture(page: Page, empty = false) {
  const activity = {
    minutes: 124.2,
    answers: 420,
    introduced: 61,
    timed: 415,
    recallAttempts: 300,
    recalled: 268,
  };
  const none = { minutes: 0, answers: 0, introduced: 0, timed: 0, recallAttempts: 0, recalled: 0 };
  const today = {
    minutes: 12.5,
    answers: 32,
    introduced: 5,
    timed: 32,
    recallAttempts: 24,
    recalled: 22,
  };
  await page.route(
    (url) => url.pathname === '/api/study/progress',
    (route) => {
      const group = new URL(route.request().url()).searchParams.get('group');
      return route.fulfill({
        json: {
          revision: 42,
          since: '2026-11-01',
          through: '2026-11-30',
          activity: empty ? none : activity,
          days: Array.from({ length: 30 }, (_, i) => ({
            date: `2026-11-${String(i + 1).padStart(2, '0')}`,
            answers: empty ? 0 : i === 29 ? today.answers : i === 28 ? 28 : i % 3 ? 20 : 0,
          })),
          today: empty ? none : today,
          breakdown: empty
            ? []
            : [
                {
                  key: '1',
                  label: group === 'source' ? 'Lesson one' : 'de',
                  wave: null,
                  activeCards: 180,
                  startedCards: 75,
                  activity,
                },
              ],
          nextOffset: null,
          forecast: [14, 7.7, 6.1, 4.7, 5.3, 2, 6, 8, 6, 4, 5, 3, 4, 9].map((minutes, index) => ({
            date: index === 0 ? '2026-11-30' : `2026-12-${String(index).padStart(2, '0')}`,
            plannedMinutes: index === 0 ? 2.5 : 15,
            minutes: empty ? 0 : minutes,
          })),
          backlog: empty
            ? { active: false, overdueCards: 0, clearedToday: 0, minutes: 0, clearBy: null }
            : {
                active: true,
                overdueCards: 70,
                clearedToday: 15,
                minutes: 12,
                clearBy: '2026-12-02',
              },
          recallEstimate: empty ? null : { date: '2026-12-07', probability: 0.81, cards: 64 },
        } satisfies Progress,
      });
    },
  );
}
