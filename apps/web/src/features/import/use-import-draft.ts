import { useBlocker } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { hasImportDraftContent, importDraftVisit, saveImportDraft } from './import-drafts';

import type { ImportDraft, ImportPreparation } from './import-drafts';

/** One Import's autosave, with navigation waiting for the latest committed version. */
export function useImportDraft(initial: ImportDraft) {
  const current = useRef(initial);
  const version = useRef(0);
  const savedVersion = useRef(0);
  const saving = useRef<Promise<boolean> | undefined>(undefined);
  const guard = useRef(importDraftVisit(initial.accountId));
  const committedAttempt = useRef(initial.delivery?.attempt.batchId);
  const [draft, setDraft] = useState(initial);
  const [status, setStatus] = useState<'idle' | 'saved' | 'dirty' | 'saving' | 'failed'>(
    initial.revision > 0 ? 'saved' : 'idle',
  );
  const [conflict, setConflict] = useState(false);
  const hasPendingWork = useCallback(
    () =>
      version.current !== savedVersion.current &&
      (current.current.revision > 0 || hasImportDraftContent(current.current)),
    [],
  );

  const persist = useCallback((): Promise<boolean> => {
    if (saving.current) return saving.current;
    if (!hasPendingWork()) return Promise.resolve(true);
    const run = async () => {
      try {
        guard.current();
        setStatus('saving');
        do {
          const at = version.current;
          const saved = await saveImportDraft(current.current);
          guard.current();
          committedAttempt.current = saved.delivery?.attempt.batchId;
          current.current = { ...current.current, revision: saved.revision };
          savedVersion.current = at;
        } while (savedVersion.current !== version.current);
        setStatus('saved');
        setDraft(current.current);
        setConflict(false);
        return true;
      } catch (error) {
        console.warn(
          'Import draft persistence failed',
          error instanceof Error ? error.name : 'unknown',
          error instanceof Error && /^[a-z][a-z_]{0,80}$/.test(error.message)
            ? error.message
            : undefined,
        );
        setStatus('failed');
        setConflict(error instanceof Error && error.message === 'import_draft_conflict');
        return false;
      } finally {
        saving.current = undefined;
      }
    };
    saving.current = run();
    return saving.current;
  }, [hasPendingWork]);

  function replace(next: ImportDraft) {
    guard.current();
    current.current = { ...next, revision: current.current.revision };
    version.current++;
    setDraft(current.current);
    setStatus(hasPendingWork() || saving.current ? 'dirty' : 'idle');
  }
  function edit(patch: Partial<ImportPreparation>) {
    replace({ ...current.current, preparation: { ...current.current.preparation, ...patch } });
  }
  function delivery(value: ImportDraft['delivery']) {
    if (value) replace({ ...current.current, delivery: value });
    else {
      const { delivery: _previous, ...rest } = current.current;
      replace(rest);
    }
  }

  useEffect(() => {
    if (status !== 'dirty') return;
    const timer = setTimeout(() => void persist(), 350);
    return () => clearTimeout(timer);
  }, [draft, status, persist]);

  useEffect(() => {
    const flush = () => void persist();
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [persist]);

  const unsaved = status === 'dirty' || status === 'saving' || status === 'failed';
  const navigation = useBlocker({
    withResolver: true,
    shouldBlockFn: () => (saving.current || hasPendingWork() ? persist().then((ok) => !ok) : false),
    enableBeforeUnload: unsaved,
  });

  return {
    draft,
    edit,
    delivery,
    persist,
    status,
    conflict,
    navigation,
    current,
    committedAttempt,
  };
}
