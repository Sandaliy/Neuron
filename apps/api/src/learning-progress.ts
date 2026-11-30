import {
  RATING,
  budgetForDay,
  carryOverMinutes,
  createBudget,
  createSchedulerConfig,
  createWorkloadConfig,
  dayIndexOf,
  dayStartOf,
  detectBacklog,
  estimateAnswerTimes,
  defaultAnswerTimes,
  forecast,
  overdueCards,
  ratingDistribution,
  retrievability,
} from '@neuron/core';
import type { WorkloadCard, WorkloadReview } from '@neuron/core';
import {
  learningWaves,
  planningLanguages,
  resolveDeckSettings,
  studyDecks,
  studyMinutesSpent,
  studyPools,
} from '@neuron/shared';
import type { Progress, ProgressGroup, StudyActivity } from '@neuron/shared';

import { toSchedulingState } from './db/repositories/mapping.js';

import type { AccountRow, CardRow, DeckRow, NoteRow } from './db/repositories/index.js';

const ACTIVITY_DAYS = 30;
const FORECAST_DAYS = 14;
const RECALL_DAYS = 7;
const GROUP_PAGE = 25;

const blank = (): StudyActivity => ({
  minutes: 0,
  answers: 0,
  introduced: 0,
  timed: 0,
  recallAttempts: 0,
  recalled: 0,
});

function record(activity: StudyActivity, log: WorkloadReview) {
  activity.minutes += log.durationMs / 60_000;
  activity.answers++;
  if (log.durationMs > 0) activity.timed++;
  if (log.stateBefore === 'new') activity.introduced++;
  if (log.stateBefore === 'review') {
    activity.recallAttempts++;
    if (log.rating !== RATING.again) activity.recalled++;
  }
}

function calendarDate(day: number) {
  return new Date(day * 86_400_000).toISOString().slice(0, 10);
}

/** Measures one account snapshot from retained answers and its active Study workload. */
export function learningProgress({
  account,
  collections,
  cards,
  notes,
  typeNames,
  logs,
  group,
  offset,
  now,
}: {
  account: AccountRow;
  collections: DeckRow[];
  cards: CardRow[];
  notes: Pick<NoteRow, 'id' | 'source' | 'noteTypeId' | 'rank' | 'triage'>[];
  typeNames: ReadonlyMap<string, string>;
  logs: readonly (WorkloadReview & { priorDue: Date | null })[];
  group: ProgressGroup;
  offset: number;
  now: Date;
}): Progress {
  const settings = resolveDeckSettings([account.settings]);
  const config = createWorkloadConfig({
    scheduler: createSchedulerConfig({
      timezone: account.timezone,
      dayCutoffHour: account.dayCutoffHour,
      desiredRetention: settings.targetRetention,
    }),
    budget: { minutesByWeekday: settings.budgetMinutes, allowCarryOver: settings.allowCarryOver },
    maximumNewCardsPerDay: settings.maximumNewCardsPerDay,
  });
  const { scheduler, budget } = config;
  const today = dayIndexOf(now, scheduler);
  const firstDay = today - ACTIVITY_DAYS + 1;
  const decks = studyDecks(collections);
  const byDeck = new Map(collections.map((deck) => [deck.id, deck]));
  const liveIds = new Set(decks.map(({ id }) => id));
  const labels = new Map(
    decks.map((deck) => [
      deck.id,
      [...deck.path, deck.id]
        .map((id) => byDeck.get(id)?.name)
        .filter(Boolean)
        .join(' / '),
    ]),
  );
  const languages = planningLanguages(collections, account.settings.targetLanguage);
  const byNote = new Map(notes.map((note) => [note.id, note]));
  const allWork: WorkloadCard[] = cards
    .filter(({ deckId }) => liveIds.has(deckId))
    .map((card) => ({
      ...card,
      direction: card.direction as WorkloadCard['direction'],
      scheduling: toSchedulingState(card),
    }));
  const included = new Set(
    decks.filter((deck) => deck.settings?.dailyStudyIncluded !== false).map(({ id }) => id),
  );
  const work = allWork.filter((card) => included.has(card.deckId!));
  const waveByNote = new Map<string, number>();
  if (group === 'wave') {
    const waves = learningWaves(
      allWork,
      new Map(notes.map(({ id, rank, triage }) => [id, { rank, unsure: triage === 'unsure' }])),
      new Set(decks.filter((deck) => deck.waveOrder === 'rank').map(({ id }) => id)),
    );
    for (const card of waves.cards)
      waveByNote.set(card.noteId, Math.floor((card.admissionRank ?? 0) / 3) + 1);
  }
  const groups = new Map<string, Progress['breakdown'][number]>();
  function bucket(row: Pick<WorkloadCard, 'deckId' | 'direction' | 'noteId'> | WorkloadReview) {
    const deckId = row.deckId ?? '';
    const noteId = row.noteId ?? '';
    const note = byNote.get(noteId);
    const deck = labels.get(deckId);
    let key: string | null = null;
    let label: string | null = null;
    let wave: number | null = null;
    switch (group) {
      case 'language':
        key = label = languages.get(deckId) ?? null;
        break;
      case 'deck':
        key = deck === undefined ? null : deckId;
        label = deck ?? null;
        break;
      case 'source':
        key = label = note?.source ?? null;
        break;
      case 'wave':
        wave = waveByNote.get(noteId) ?? null;
        key = wave === null ? null : `${deckId}/${wave}`;
        label = wave === null ? null : (deck ?? null);
        break;
      case 'type':
        key = label = note ? (typeNames.get(note.noteTypeId) ?? null) : null;
        break;
      case 'direction':
        key = label = row.direction;
        break;
    }
    const identity = JSON.stringify(key);
    let result = groups.get(identity);
    if (!result) {
      result = { key: identity, label, wave, activeCards: 0, startedCards: 0, activity: blank() };
      groups.set(identity, result);
    }
    return result;
  }

  for (const card of allWork) {
    const stats = bucket(card);
    stats.activeCards++;
    if (card.scheduling.state !== 'new') stats.startedCards++;
  }
  const activity = blank();
  const days = Array.from({ length: ACTIVITY_DAYS }, (_, index) => ({
    date: calendarDate(firstDay + index),
    answers: 0,
  }));
  const todayActivity = blank();
  const overdue = new Set(overdueCards(work, config, now).map((card) => card.id));
  const inStudy = new Set(work.map((card) => card.id));
  const cleared = new Set<string>();
  for (const log of logs) {
    const day = dayIndexOf(log.reviewedAt, scheduler);
    if (day < firstDay || day > today) continue;
    days[day - firstDay]!.answers++;
    record(activity, log);
    record(bucket(log).activity, log);
    if (day === today) {
      record(todayActivity, log);
      if (
        log.stateBefore !== 'new' &&
        log.priorDue &&
        dayIndexOf(log.priorDue, scheduler) < today &&
        inStudy.has(log.cardId) &&
        !overdue.has(log.cardId)
      )
        cleared.add(log.cardId);
    }
  }

  const times = estimateAnswerTimes(logs, config.answerSeconds);
  const queueTimes = defaultAnswerTimes(config.answerSeconds);
  const ratings = ratingDistribution(logs);
  const backlog = detectBacklog(work, budget, config, now, queueTimes);
  const shares = account.settings.languageShares ?? null;
  const pools = studyPools(work, logs, shares, languages);
  const extra = carryOverMinutes(logs, budget, scheduler, now);
  const offeredToday = budgetForDay(today, budget) + extra;
  const remainingToday = Math.max(0, offeredToday - studyMinutesSpent(logs, config, now));
  const forward = Array.from({ length: FORECAST_DAYS }, (_, index) => ({
    date: calendarDate(today + index),
    plannedMinutes: index === 0 ? remainingToday : budgetForDay(today + index, budget),
    minutes: 0,
  }));
  let active = backlog.active;
  const recoveryDates: (string | null)[] = [];
  let remainingOverdueMinutes = 0;
  const groupsWithCapacity = [...pools.values()].map((pool) => ({
    ...pool,
    left: Math.max(0, offeredToday * pool.share - studyMinutesSpent(pool.logs, config, now)),
  }));
  const poolMinutesLeft = groupsWithCapacity.reduce((total, pool) => total + pool.left, 0);
  const todayFactor = poolMinutesLeft > remainingToday ? remainingToday / poolMinutesLeft : 1;
  for (const pool of groupsWithCapacity) {
    if (!pool.cards.length) continue;
    const localBudget = createBudget({
      minutesByWeekday: budget.minutesByWeekday.map((minutes) => minutes * pool.share),
    });
    const localBacklog = detectBacklog(pool.cards, localBudget, config, now, queueTimes);
    const measured = detectBacklog(pool.cards, localBudget, config, now, times).overdueMinutes;
    active ||= localBacklog.active;
    remainingOverdueMinutes += measured;
    let debt = measured;
    let clearBy: string | null = null;
    const load = forecast({
      cards: pool.cards,
      config,
      now,
      times,
      ratings,
      horizonDays: FORECAST_DAYS,
    });
    for (const [index, day] of load.entries()) {
      const slot = forward[index]!;
      slot.minutes += day.minutes;
      const capacity = index === 0 ? pool.left * todayFactor : slot.plannedMinutes * pool.share;
      const otherWork = index === 0 ? Math.max(0, day.minutes - measured) : day.minutes;
      debt -= Math.max(0, capacity - otherWork);
      if (clearBy === null && debt <= 0) clearBy = slot.date;
    }
    if (localBacklog.overdueCount > 0) recoveryDates.push(clearBy);
  }
  const clearBy = recoveryDates.every((date) => date !== null)
    ? (recoveryDates.toSorted().at(-1) ?? null)
    : null;
  const targetDay = today + RECALL_DAYS;
  const target = dayStartOf(targetDay, scheduler);
  const scheduled = work.filter((card) => card.scheduling.state === 'review');
  const ordered = [...groups.values()].sort(
    (a, b) =>
      (a.label === null ? 1 : 0) - (b.label === null ? 1 : 0) ||
      (a.label ?? '').localeCompare(b.label ?? '') ||
      (a.wave ?? 0) - (b.wave ?? 0) ||
      a.key.localeCompare(b.key),
  );
  return {
    revision: account.currentRev,
    since: calendarDate(firstDay),
    through: calendarDate(today),
    days,
    today: todayActivity,
    activity,
    breakdown: ordered.slice(offset, offset + GROUP_PAGE),
    nextOffset: offset + GROUP_PAGE < ordered.length ? offset + GROUP_PAGE : null,
    forecast: forward,
    backlog: {
      active,
      overdueCards: backlog.overdueCount,
      minutes: remainingOverdueMinutes,
      clearedToday: cleared.size,
      clearBy,
    },
    recallEstimate: scheduled.length
      ? {
          date: calendarDate(targetDay),
          cards: scheduled.length,
          probability:
            scheduled.reduce(
              (total, card) => total + retrievability(card.scheduling, target, scheduler),
              0,
            ) / scheduled.length,
        }
      : null,
  };
}
