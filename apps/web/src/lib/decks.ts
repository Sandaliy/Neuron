import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { deckLanguagesSchema, resolveDeckSettings, uuidV7 } from '@neuron/shared';
import type {
  Deck,
  DeckLanguages,
  DeckNode,
  DeckSettings,
  ResolvedDeckSettings,
} from '@neuron/shared';

import { request } from './api';
import { renames, renameOverlay, saveRename } from './collection-outbox';
import { localDeckTree } from './collection-read';
import { collectionRead } from './collection-transport';
import { hasDownloadedCreationParent, saveDeckCreation } from './deck-creation';
import { projectDeck } from './deck-projection';
import { writeEntities } from './entity-writes';
import { accountEpoch, offlineState } from './offline';

import type { QueryClient } from '@tanstack/react-query';

/**
 * The library, in one request, and the six things that can change it.
 *
 * `GET /api/decks` returns the whole tree with the counts already rolled up
 * over each subtree, from two queries on the server. Asking per deck instead
 * would put one round trip per row on the first screen anybody sees.
 *
 * Name and settings edits patch their fields locally. Structural moves also
 * rebuild ancestor counts, then reconcile the server-owned hierarchy.
 */
export const DECK_TREE_KEY = ['decks'] as const;

/**
 * The query itself, apart from the hook that reads it.
 *
 * Both screens behind the session gate read this, and the gate does not render
 * them until it knows who is signed in. That made two round trips in a row for
 * the first screen anybody sees, one waiting on the other, which on a cold
 * function is two cold starts end to end. Starting it from the entry point
 * instead means the two questions are asked at the same time.
 */
export function deckTreeQuery() {
  return {
    queryKey: DECK_TREE_KEY,
    networkMode: 'always',
    queryFn: async ({ signal, client }: { signal: AbortSignal; client: QueryClient }) => {
      const data = await collectionRead(
        '/decks',
        signal,
        localDeckTree,
        (value) => client.setQueryData(DECK_TREE_KEY, value, { updatedAt: 0 }),
        () => !client.getQueryData(DECK_TREE_KEY),
      );
      const accountId = offlineState().accountId;
      if (!accountId || data.local) return data;
      const entries = await renames(accountId).catch(() => []);
      const overlay = (rows: readonly DeckNode[]): DeckNode[] =>
        rows.map((row) => ({
          ...row,
          name: renameOverlay(entries, row.id, row.rev) ?? row.name,
          children: overlay(row.children),
        }));
      return { ...data, decks: overlay(data.decks) };
    },
  } as const;
}

export function useDeckTree() {
  const query = useQuery({ ...deckTreeQuery(), select: (data) => data.decks });
  const client = useQueryClient();
  return { ...query, local: client.getQueryData<{ local?: true }>(DECK_TREE_KEY)?.local === true };
}

/** Everything waiting across the whole collection, roots included. */
export function totals(decks: readonly DeckNode[]): { due: number; fresh: number } {
  // The counts are already rolled up, so only the roots are added. Walking the
  // whole tree would count every card once per level of nesting above it.
  return decks.reduce((sum, deck) => ({ due: sum.due + deck.due, fresh: sum.fresh + deck.fresh }), {
    due: 0,
    fresh: 0,
  });
}

/** Every deck in the tree, flattened, parents before children. */
export function flatten(decks: readonly DeckNode[]): DeckNode[] {
  return decks.flatMap((deck) => [deck, ...flatten(deck.children)]);
}

/** One deck out of the tree, by id. */
export function findDeck(decks: readonly DeckNode[], id: string): DeckNode | undefined {
  return flatten(decks).find((deck) => deck.id === id);
}

/** Freeze the location the learner is choosing, independently of a later pull. */
export function creationAncestors(tree: readonly DeckNode[], parentId: string | null): Deck[] {
  const byId = new Map(flatten(tree).map((row) => [row.id, row]));
  const chain: Deck[] = [];
  const seen = new Set<string>();
  while (parentId !== null) {
    const row = byId.get(parentId);
    if (!row || row.kind !== 'folder' || seen.has(parentId) || seen.size >= 8)
      throw new Error('collection_create_parent');
    seen.add(parentId);
    chain.unshift({ ...row });
    parentId = row.parentId;
  }
  return chain;
}

/**
 * The settings that apply inside a deck, its ancestors included.
 *
 * The same walk the api does before it creates a card, run here so the editor
 * and the import screen can say which language a deck is about without asking.
 *
 * @param decks the whole tree
 * @param id which deck
 * @returns settings with every question answered
 */
export function settingsFor(decks: readonly DeckNode[], id: string): ResolvedDeckSettings {
  const all = flatten(decks);
  const deck = all.find((entry) => entry.id === id);

  if (!deck) {
    return resolveDeckSettings([]);
  }

  const byId = new Map(all.map((entry) => [entry.id, entry]));
  const chain = [deck];
  const seen = new Set([deck.id]);
  let parent = deck.parentId;
  while (parent !== null && !seen.has(parent)) {
    seen.add(parent);
    const ancestor = byId.get(parent);
    if (!ancestor) break;
    chain.unshift(ancestor);
    parent = ancestor.parentId;
  }

  return resolveDeckSettings(chain.map((entry) => entry?.settings ?? null));
}

/**
 * Whether a deck can be moved into another one.
 *
 * Refused here as well as by the server. A picker that lets somebody choose a
 * target and then answers with a refusal has wasted the choice; the targets
 * that cannot work are disabled with the reason next to them.
 *
 * @param decks the whole tree
 * @param moving the deck being moved
 * @param target where it would go, or null for the root
 * @returns why not, or undefined when it is allowed
 */
export function moveProblem(
  decks: readonly DeckNode[],
  moving: string,
  target: string | null,
): 'self' | 'descendant' | 'same' | 'deck' | undefined {
  const deck = findDeck(decks, moving);

  if (!deck) {
    return undefined;
  }

  if (target !== null && findDeck(decks, target)?.kind !== 'folder') return 'deck';

  if (target === moving) {
    return 'self';
  }

  if ((deck.parentId ?? null) === target) {
    return 'same';
  }

  if (target !== null && findDeck(decks, target)?.path.includes(moving) === true) {
    return 'descendant';
  }

  return undefined;
}

/** Everything a deck row can be asked to do. */
export function useDeckActions() {
  const settingsVersion = useRef(0);
  const client = useQueryClient();
  // Cache reconciliation is follow-up work. A confirmed write must remain a
  // success even when a best-effort refresh is unavailable (for example during
  // a cold/briefly disconnected production request).
  const refresh = () => {
    void client.invalidateQueries({ queryKey: DECK_TREE_KEY }).catch(() => undefined);
  };
  const refreshScopedTags = () =>
    void client.invalidateQueries({ predicate: (query) => query.meta?.['scopedTags'] === true });

  const create = useMutation({
    onMutate: () => client.cancelQueries({ queryKey: DECK_TREE_KEY, exact: true }),
    mutationFn: async ({
      owner,
      ...input
    }: {
      name: string;
      parentId: string | null;
      kind: 'folder' | 'deck';
      /** Required for a deck, never sent for a folder. */
      languages?: Partial<DeckLanguages>;
      owner: { accountId: string | null; epoch: number };
      observedAncestors: readonly Deck[];
    }) => {
      const active = () =>
        owner.accountId === offlineState().accountId && owner.epoch === accountEpoch();
      if (!active()) throw new Error('collection_account_changed');
      // A new deck is never made without both languages, online or offline.
      const languages =
        input.kind === 'deck' ? deckLanguagesSchema.safeParse(input.languages) : undefined;
      if (languages && !languages.success) throw new Error('collection_create_languages');
      const settings = languages?.data;
      const state = offlineState();
      if (state.available || state.offline || !state.validated) {
        try {
          if (
            state.offline ||
            !state.validated ||
            input.parentId === null ||
            (await hasDownloadedCreationParent(input.parentId))
          ) {
            const saved = await saveDeckCreation(
              owner,
              {
                entityId: uuidV7(),
                name: input.name,
                kind: input.kind,
                parentId: input.parentId,
                ...(settings === undefined ? {} : { settings }),
              },
              input.observedAncestors,
            );
            return { saved };
          }
        } catch (error) {
          if (
            error instanceof Error &&
            ['collection_create_parent', 'collection_create_name'].includes(error.message)
          )
            throw error;
          throw new Error('collection_create_storage', { cause: error });
        }
      }
      if (!active()) throw new Error('collection_account_changed');
      return request<{ deck: Deck }>('/decks', {
        method: 'POST',
        // The id is generated here rather than by the server, so that a retry
        // after a timeout that actually landed does not make a second deck.
        body: {
          id: uuidV7(),
          name: input.name,
          kind: input.kind,
          parentId: input.parentId,
          ...(settings === undefined ? {} : { settings }),
        },
      });
    },
    onSuccess: (response) => {
      if (!('deck' in response)) return;
      const { deck } = response;
      // An acknowledged empty collection can appear from the write response.
      // The background read still owns final ordering and aggregate counts.
      client.setQueryData<{ decks: DeckNode[] }>(DECK_TREE_KEY, (cached) => {
        if (!cached || findDeck(cached.decks, deck.id)) return cached;
        const created: DeckNode = {
          ...deck,
          path: [],
          children: [],
          due: 0,
          fresh: 0,
          noteCount: 0,
          nextDue: null,
        };
        return {
          decks: relocate([...cached.decks, created], { id: deck.id, parentId: deck.parentId }),
        };
      });
      refresh();
    },
  });

  const rename = useMutation({
    mutationKey: ['collection-rename'],
    onMutate: (input: { id: string; name: string; observed?: Deck }) => ({
      rollback: projectDeck(client, input.id, { name: input.name }),
    }),
    onError: (_error, _input, context) => context?.rollback(),
    mutationFn: (input: { id: string; name: string; observed?: Deck }) =>
      writeEntities(client, [input.id], async () => {
        const state = offlineState();
        if (state.available || state.offline) {
          try {
            return await saveRename(input.id, input.name, undefined, input.observed);
          } catch (error) {
            if (error instanceof Error && error.message === 'collection_rename_pending')
              throw error;
            throw new Error('collection_rename_storage', { cause: error });
          }
        }
        if (state.accountId) {
          const entries = await renames(state.accountId).catch((error) => {
            throw new Error('collection_rename_storage', { cause: error });
          });
          if (entries.some((entry) => entry.entityId === input.id && entry.state === 'pending'))
            throw new Error('collection_rename_pending');
        }
        return request<{ deck: Deck }>(`/decks/${input.id}`, {
          method: 'PATCH',
          body: { name: input.name },
        });
      }),
    onSuccess: (response) => {
      if ('deck' in response) {
        const confirmed = response.deck;
        client.setQueryData<{ decks: DeckNode[]; local?: true }>(DECK_TREE_KEY, (cached) => {
          if (!cached) return cached;
          const advance = (rows: readonly DeckNode[]): DeckNode[] =>
            rows.map((row) => ({
              ...row,
              ...(row.id === confirmed.id && row.name === confirmed.name
                ? { rev: confirmed.rev, updatedAt: confirmed.updatedAt }
                : {}),
              children: advance(row.children),
            }));
          return { ...cached, decks: advance(cached.decks) };
        });
      }
      void client.invalidateQueries({ queryKey: DECK_TREE_KEY, refetchType: 'none' });
    },
  });

  const update = useMutation({
    mutationKey: ['study-configuration'],
    onMutate: async (input: { id: string; settings: DeckSettings | null }) => {
      const version = ++settingsVersion.current;
      const rollback = projectDeck(client, input.id, { settings: input.settings });
      return { rollback, version };
    },
    onError: (_error, _input, context) => context?.rollback(),
    mutationFn: (input: { id: string; settings: DeckSettings | null }) =>
      writeEntities(client, [input.id], () =>
        request<{ deck: Deck }>(`/decks/${input.id}`, {
          method: 'PATCH',
          body: { settings: input.settings },
        }),
      ),
    onSuccess: ({ deck }, _input, context) => {
      if (context.version !== settingsVersion.current) return;
      client.setQueryData<{ decks: DeckNode[] }>(DECK_TREE_KEY, (cached) => {
        if (!cached) return cached;
        const replace = (rows: readonly DeckNode[]): DeckNode[] =>
          rows.map((row) => ({
            ...row,
            ...(row.id === deck.id
              ? { settings: deck.settings, rev: deck.rev, updatedAt: deck.updatedAt }
              : {}),
            children: replace(row.children),
          }));
        return { decks: replace(cached.decks) };
      });
      // The response owns settings. Counts refresh on the next collection visit;
      // Today obtains admission directly, after the configuration write settles.
      void client.invalidateQueries({ queryKey: DECK_TREE_KEY, refetchType: 'none' });
      if (_input.settings?.ladder) void client.invalidateQueries({ queryKey: ['notes'] });
      else refreshScopedTags();
      void client.invalidateQueries({ queryKey: ['study-plan'] });
    },
  });

  const move = useMutation({
    onMutate: async (input: { id: string; parentId: string | null; beforeId?: string | null }) => {
      await client.cancelQueries({ queryKey: DECK_TREE_KEY, exact: true });
      const previous = client.getQueryData<{ decks: DeckNode[] }>(DECK_TREE_KEY);
      if (previous) client.setQueryData(DECK_TREE_KEY, { decks: relocate(previous.decks, input) });
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) client.setQueryData(DECK_TREE_KEY, context.previous);
    },
    mutationFn: (input: { id: string; parentId: string | null; beforeId?: string | null }) =>
      request<{ deck: Deck }>(`/decks/${input.id}/move`, {
        method: 'POST',
        body: { parentId: input.parentId, beforeId: input.beforeId ?? null },
      }),
    onSuccess: () => {
      refresh();
      refreshScopedTags();
    },
  });

  const reorder = useMutation({
    mutationFn: (input: { parentId: string | null; order: readonly string[] }) =>
      request<{ decks: Deck[] }>('/decks/reorder', {
        method: 'POST',
        body: { parentId: input.parentId, order: input.order },
      }),
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: (id: string) => request<{ deleted: number }>(`/decks/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      refresh();
      refreshScopedTags();
    },
  });

  const restore = useMutation({
    mutationFn: (id: string) =>
      request<{ restored: number }>(`/decks/${id}/restore`, { method: 'POST' }),
    onSuccess: () => {
      refresh();
      refreshScopedTags();
    },
  });

  return { create, rename, update, move, reorder, remove, restore };
}

/** Rebuild paths and folder rollups in the same local update as placement. */
function relocate(
  tree: readonly DeckNode[],
  input: { id: string; parentId: string | null; beforeId?: string | null },
): DeckNode[] {
  const rows = flatten(tree).map((row) => ({ ...row, children: [] as DeckNode[] }));
  const moving = rows.find((row) => row.id === input.id);
  if (!moving) return [...tree];
  moving.parentId = input.parentId;
  const siblings = rows
    .filter((row) => row.parentId === input.parentId && row.id !== moving.id)
    .sort((a, b) => a.position - b.position);
  const at = input.beforeId
    ? siblings.findIndex((row) => row.id === input.beforeId)
    : siblings.length;
  siblings.splice(Math.max(0, at), 0, moving);
  siblings.forEach((row, index) => {
    row.position = index;
  });
  function level(parentId: string | null, path: string[]): DeckNode[] {
    return rows
      .filter((row) => row.parentId === parentId)
      .sort((a, b) => a.position - b.position)
      .map((row) => {
        const children = level(row.id, [...path, row.id]);
        const nextDue = children.reduce<string | null>((earliest, child) => {
          const candidate = child.nextDue ?? null;
          if (!candidate) return earliest;
          return !earliest || candidate < earliest ? candidate : earliest;
        }, null);
        return {
          ...row,
          path,
          children,
          ...(row.kind === 'folder'
            ? {
                ...(row.noteCount === undefined
                  ? {}
                  : { noteCount: children.reduce((sum, c) => sum + (c.noteCount ?? 0), 0) }),
                due: children.reduce((sum, c) => sum + c.due, 0),
                fresh: children.reduce((sum, c) => sum + c.fresh, 0),
                nextDue,
              }
            : {}),
        };
      });
  }
  return level(null, []);
}
