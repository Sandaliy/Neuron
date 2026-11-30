import type { Progress } from '@neuron/shared';

import type { Page } from '@playwright/test';

export async function useProgressFixture(page: Page) {
  const activity = {
    minutes: 124.2,
    answers: 420,
    introduced: 61,
    timed: 415,
    recallAttempts: 300,
    recalled: 268,
  };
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
          activity,
          today,
          breakdown: [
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
            minutes,
          })),
          backlog: {
            active: true,
            overdueCards: 70,
            clearedToday: 15,
            minutes: 12,
            clearBy: '2026-12-02',
          },
          recallEstimate: { date: '2026-12-07', probability: 0.81, cards: 64 },
        } satisfies Progress,
      });
    },
  );
}
