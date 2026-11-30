import { z } from 'zod';

import type { WorkloadCard } from '@neuron/core';

/**
 * Learning waves: a Deck's new material, cut into finite pieces.
 *
 * A Deck's Notes in Study are ordered by source or frequency rank and cut into
 * waves of {@link WAVE_SIZE}. The wave now
 * entering Study is the first one that still holds a Note with no answered
 * Card. Nothing is stored: every device works the waves out from the Cards it
 * plans with, so the server and an offline plan agree by construction.
 *
 * A wave decides which new Cards fill the places the workload throttle allows,
 * never how many places there are. Inside a wave, Unsure Notes come before New
 * ones, so a quick check settles them early. Nothing moves further than one
 * wave ahead of its place in the chosen order.
 *
 * Known, Set aside and Draft Notes have no Cards in planning, so they are in no
 * wave. A Note started again with Restart learning is back in its own wave and
 * is among the first to return.
 *
 * A direction opened by progression is a new Card on a Note that has already
 * started. It is not a new Note: it never counts towards a wave's started or
 * waiting Notes, and it goes before the new Notes of its own and later waves.
 * That is the same rule as reviews before new material: the Note was taken on
 * already, and its next direction is what the ladder owes it. The throttle
 * still decides how many new Cards start in all, so opened directions slow the
 * intake of new Notes rather than adding work the budget did not allow.
 */

/** Notes in one wave. */
export const WAVE_SIZE = 50;

export const waveOrderSchema = z.enum(['source', 'rank']);
export type WaveOrder = z.infer<typeof waveOrderSchema>;

export const deckWaveSchema = z.object({
  deckId: z.string(),
  /** Omitted for source order, including plans from older servers. */
  order: waveOrderSchema.optional(),
  /** The wave now entering Study, from 1. Zero once every Note has started. */
  number: z.number().int().min(0),
  /** Waves in the Deck, finished ones included. */
  count: z.number().int().min(0),
  /** Notes in the current wave. */
  size: z.number().int().min(0),
  /** Notes of the current wave with an answered Card. */
  started: z.number().int().min(0),
  /** Notes of the current wave not started yet. */
  waiting: z.number().int().min(0),
  /** Of those waiting, the Unsure ones, which start first. */
  unsure: z.number().int().min(0),
  /** Notes not started in the waves after this one. */
  later: z.number().int().min(0),
  /** Notes of this Deck that today's plan starts. */
  today: z.number().int().min(0),
  /** New Cards on started Notes, opened by progression or by hand, not yet answered. */
  directionsWaiting: z.number().int().min(0).default(0),
  /** Of those, how many today's plan starts. */
  directionsToday: z.number().int().min(0).default(0),
});
export type DeckWave = z.infer<typeof deckWaveSchema>;

/**
 * Admission rank of a new Card: its wave first; inside it, a started Note's
 * next direction, then Unsure Notes, then New ones.
 */
export function waveRank(wave: number, unsure: boolean, startedNote = false): number {
  return wave * 3 + (startedNote ? 0 : unsure ? 1 : 2);
}

interface WaveNote {
  readonly id: string;
  started: boolean;
}

export interface WaveNoteMetadata {
  readonly rank: number | null;
  readonly unsure: boolean;
}

/**
 * Ranks every Card by its Note's wave and summarises each Deck's current wave.
 *
 * @param cards the Cards planning sees, Notes in Study only
 * @param metadata saved ranks and Unsure marks by Note id
 * @param rankedDecks Decks that use frequency rank for waves
 * @returns the same Cards with an admission rank, and one summary per Deck
 */
export function learningWaves<T extends WorkloadCard>(
  cards: readonly T[],
  metadata: ReadonlyMap<string, WaveNoteMetadata>,
  rankedDecks: ReadonlySet<string> = new Set(),
): {
  cards: T[];
  decks: Omit<DeckWave, 'today' | 'directionsToday'>[];
  /** Notes with an answered Card: their new Cards are directions, not new Notes. */
  started: ReadonlySet<string>;
} {
  const byDeck = new Map<string, Map<string, WaveNote>>();
  for (const card of cards) {
    const deckId = card.deckId ?? '';
    let notes = byDeck.get(deckId);
    if (!notes) byDeck.set(deckId, (notes = new Map()));
    let note = notes.get(card.noteId);
    if (!note) notes.set(card.noteId, (note = { id: card.noteId, started: false }));
    if (card.scheduling.state !== 'new') note.started = true;
  }

  const admission = new Map<string, number>();
  const decks: Omit<DeckWave, 'today' | 'directionsToday'>[] = [];
  const started = new Set<string>();
  for (const notes of byDeck.values())
    for (const note of notes.values()) if (note.started) started.add(note.id);
  const directionsWaiting = new Map<string, number>();
  for (const card of cards)
    if (card.scheduling.state === 'new' && started.has(card.noteId))
      directionsWaiting.set(card.deckId ?? '', (directionsWaiting.get(card.deckId ?? '') ?? 0) + 1);
  for (const [deckId, notes] of [...byDeck].sort(([a], [b]) => a.localeCompare(b))) {
    const ranked = rankedDecks.has(deckId);
    const rankOf = (id: string) => metadata.get(id)?.rank ?? Infinity;
    // Version 7 ids preserve source order, including ties and unranked Notes.
    const ordered = [...notes.values()].sort(
      (a, b) => (ranked ? rankOf(a.id) - rankOf(b.id) : 0) || a.id.localeCompare(b.id),
    );
    ordered.forEach((note, index) => {
      const rank = waveRank(
        Math.floor(index / WAVE_SIZE),
        metadata.get(note.id)?.unsure === true,
        note.started,
      );
      // The fraction preserves the chosen order within a priority group.
      admission.set(note.id, ranked ? rank + (index % WAVE_SIZE) / WAVE_SIZE : rank);
    });
    const firstWaiting = ordered.findIndex((note) => !note.started);
    const current = firstWaiting < 0 ? -1 : Math.floor(firstWaiting / WAVE_SIZE);
    const members =
      current < 0 ? [] : ordered.slice(current * WAVE_SIZE, (current + 1) * WAVE_SIZE);
    const waiting = members.filter((note) => !note.started);
    decks.push({
      deckId,
      ...(ranked ? { order: 'rank' as const } : {}),
      number: current + 1,
      count: Math.ceil(ordered.length / WAVE_SIZE),
      size: members.length,
      started: members.length - waiting.length,
      waiting: waiting.length,
      unsure: waiting.filter((note) => metadata.get(note.id)?.unsure).length,
      later:
        current < 0
          ? 0
          : ordered.slice((current + 1) * WAVE_SIZE).filter((note) => !note.started).length,
      directionsWaiting: directionsWaiting.get(deckId) ?? 0,
    });
  }

  return {
    cards: cards.map((card) => ({
      ...card,
      admissionRank: admission.get(card.noteId)!,
    })),
    decks,
    started,
  };
}
