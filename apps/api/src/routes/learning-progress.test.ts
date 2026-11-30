import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { RATING } from '@neuron/core';
import { cardHistorySchema, meSchema, progressSchema, uuidV7 } from '@neuron/shared';

import { createUser, repositoriesFor, testDatabase } from '../db/testing/database.js';
import { json, testServer } from '../testing/server.js';

import type { Repositories } from '../db/repositories/index.js';
import type { Hono } from 'hono';

const database = testDatabase();

describe.skipIf(!database)('learning progress over PostgreSQL and RLS', () => {
  const owner = 'progress-owner';
  const visitor = 'progress-visitor';
  let server: Hono;
  let repos: Repositories;
  let cardId: string;

  beforeAll(async () => {
    if (!database) return;
    await createUser(database, owner, { timezone: 'UTC' });
    await createUser(database, visitor);
    server = testServer(database, owner);
    repos = repositoriesFor(database, owner);
    const deck = await repos.decks.create({ name: 'German', settings: { targetLanguage: 'de' } });
    const [note] = await repos.notes.createMany([
      {
        deckId: deck.id,
        noteType: 'vocab',
        fields: { term: 'Wort', translation: 'word' },
        source: 'Lesson one',
      },
    ]);
    const [card] = await repos.cards.createMany([
      {
        noteId: note!.id,
        direction: 'recognition',
        due: new Date('2026-11-02T09:00:00Z'),
      },
    ]);
    cardId = card!.id;
    await repos.reviews.record({
      cardId,
      rating: RATING.easy,
      now: new Date('2026-11-02T09:00:00Z'),
      durationMs: 24_000,
    });
    await repos.reviews.record({
      cardId,
      rating: RATING.good,
      now: new Date('2026-11-27T15:00:00Z'),
      durationMs: 36_000,
    });
    const undone = await repos.reviews.record({
      cardId,
      rating: RATING.again,
      now: new Date('2026-11-30T07:00:00Z'),
      durationMs: 60_000,
    });
    await repos.reviews.undo(undone.review.id, uuidV7(), new Date('2026-11-30T07:01:00Z'));
    await repos.reviews.record({
      cardId,
      rating: RATING.hard,
      now: new Date('2026-11-30T03:59:00Z'),
      durationMs: 30_000,
    });
  });

  afterEach(() => vi.useRealTimers());

  it('uses study-day cutoffs, excludes undone time and leaves the revision alone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'));
    const before = await repos.account.read();
    const progress = progressSchema.parse(
      await json(await server.request('/api/study/progress?group=source'), 200),
    );
    expect(progress.activity).toEqual({
      minutes: 1.5,
      answers: 3,
      introduced: 1,
      timed: 3,
      recallAttempts: 2,
      recalled: 2,
    });
    expect(progress.today.answers).toBe(0);
    expect(progress.days?.filter((day) => day.answers)).toEqual([
      { date: '2026-11-02', answers: 1 },
      { date: '2026-11-27', answers: 1 },
      { date: '2026-11-29', answers: 1 },
    ]);
    expect(progress.days?.at(-1)).toEqual({ date: '2026-11-30', answers: 0 });
    expect(progress.breakdown[0]?.label).toBe('Lesson one');
    expect(progress.forecast).toHaveLength(14);
    expect(progress.recallEstimate?.cards).toBe(1);
    expect(progress.revision).toBe(before.currentRev);
    expect((await repos.account.read()).currentRev).toBe(before.currentRev);
    const wave = progressSchema.parse(
      await json(await server.request('/api/study/progress?group=wave'), 200),
    );
    expect(wave.breakdown[0]).toMatchObject({ label: 'German', wave: 1, startedCards: 1 });
  });

  it('shows cancellation events to the owner without exposing another account’s Card history', async () => {
    const history = cardHistorySchema.parse(
      await json(await server.request(`/api/study/history/${cardId}`), 200),
    );
    expect(history.history.map(({ kind }) => kind)).toEqual([
      'undo',
      'undone',
      'answer',
      'answer',
      'answer',
    ]);
    const other = testServer(database!, visitor);
    expect((await other.request(`/api/study/history/${cardId}`)).status).toBe(404);
    const otherProgress = progressSchema.parse(
      await json(await other.request('/api/study/progress'), 200),
    );
    expect(otherProgress.activity.answers).toBe(0);
    expect(otherProgress.breakdown).toEqual([]);
  });

  it('validates shares and preserves the plan through a legacy settings update', async () => {
    const patch = (data: object) =>
      server.request('/api/account', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
      });
    const minutesByWeekday = [0, 10, 15, 15, 20, 20, 30];
    const plan = { minutesByWeekday, allowCarryOver: false, languageShares: { de: 80 } };
    expect((await patch({ learningPlan: { ...plan, languageShares: { de: 101 } } })).status).toBe(
      400,
    );
    expect((await patch({ learningPlan: plan })).status).toBe(200);
    expect(
      (
        await patch({
          settings: {
            budgetMinutes: minutesByWeekday,
            allowCarryOver: false,
            targetRetention: 0.9,
          },
        })
      ).status,
    ).toBe(200);
    let account = meSchema.parse(await json(await server.request('/api/account'), 200));
    expect(account.languageShares).toEqual({ de: 80 });
    expect(account.settings.targetRetention).toBe(0.9);
    expect(account.settings).not.toHaveProperty('languageShares');
    expect((await patch({ learningPlan: { ...plan, languageShares: null } })).status).toBe(200);
    account = meSchema.parse(await json(await server.request('/api/account'), 200));
    expect(account.languageShares).toBeNull();
  });
});
