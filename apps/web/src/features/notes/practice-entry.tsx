import { useQuery } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { reconcilePractice } from '@neuron/shared';
import type { PracticeNote } from '@neuron/shared';

import { useTranslate } from '../../i18n/locale';
import { describe } from '../../lib/api';
import { useCapabilities } from '../../lib/capabilities';
import { useOffline } from '../../lib/offline';
import { practiceQuery } from '../../lib/practice';
import { adoptPractice, practiceRecordKey, readPractice } from '../../lib/practice-outbox';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { Progress } from '../../ui/progress';
import { ErrorState } from '../../ui/states';

/**
 * The Deck's Practice as this device knows it. The server's reconciled answer is shown while
 * nothing on the device is newer; otherwise, and whenever the server is away, the device's own.
 */
function usePracticeSummary(deckId: string) {
  const offline = useOffline();
  const capability = useCapabilities();
  const accountId = offline.accountId;
  const server = useQuery({ ...practiceQuery(deckId), enabled: capability.server });
  const local = useQuery({
    queryKey: practiceRecordKey(accountId, deckId),
    queryFn: async () => (await readPractice(accountId!, deckId)) ?? null,
    enabled: accountId !== null && !offline.signedOut,
    networkMode: 'always',
    retry: false,
  });
  useEffect(() => {
    if (server.data && accountId)
      void adoptPractice(accountId, deckId, server.data).catch(() => undefined);
  }, [server.data, accountId, deckId]);
  const record = local.data ?? undefined;
  const deviceAhead =
    !!record &&
    (record.pending.length > 0 ||
      !!record.conflict ||
      !server.data ||
      record.confirmed.version > server.data.version);
  return {
    run: deviceAhead ? (record.device ?? record.confirmed.run) : (server.data?.run ?? null),
    pending: !record && capability.server && server.isPending,
    error: record ? undefined : server.error,
    retry: () => void server.refetch(),
  };
}

export function PracticeEntry({
  deckId,
  notes,
  noteCount,
  onOpen,
}: {
  readonly deckId: string;
  readonly notes: readonly PracticeNote[] | undefined;
  readonly noteCount: number | undefined;
  readonly onOpen: (entry: 'resume' | 'setup') => void;
}) {
  const t = useTranslate();
  const capability = useCapabilities();
  // Practice runs from the downloaded collection just as well as from the server.
  const available = capability.server || capability.localCollection;
  const summary = usePracticeSummary(deckId);
  const run = useMemo(
    () => (summary.run && notes ? reconcilePractice(summary.run, notes) : summary.run),
    [summary.run, notes],
  );
  const statuses = Object.values(run?.statuses ?? {});
  const known = statuses.filter((status) => status === 'known').length;
  const learning = statuses.filter((status) => status === 'learning').length;
  const total = run ? statuses.length : (noteCount ?? 0);
  const unseen = total - known - learning;
  const complete = total > 0 && known === total;
  const busy = summary.pending || (available && noteCount === undefined && total === 0 && !run);
  const canResume = noteCount !== 0 && total > 0;
  const canConfigure = noteCount !== 0 && (noteCount !== undefined || total > 0);
  const startLabel = complete ? 'practice.viewResults' : run ? 'practice.resume' : 'practice.start';
  return (
    <Card className="flex flex-col gap-16">
      <div className="flex min-h-24 flex-wrap items-baseline justify-between gap-x-12 gap-y-4">
        <h2 className="text-17 font-semibold text-primary">{t('practice.title')}</h2>
        {total > 0 && (
          <span className="text-13 text-primary tabular-nums">
            {complete
              ? t('practice.allKnown', { total })
              : t('practice.knownSummary', { known, total })}
          </span>
        )}
      </div>
      {(total > 0 || busy) && (
        <div className="flex flex-col gap-8" aria-busy={busy || undefined}>
          <Progress value={known} max={total} label={t('practice.knownProgress')} />
          <div className="flex min-h-20 flex-wrap gap-x-16 gap-y-4 text-13 text-secondary tabular-nums">
            {total > 0 && (
              <>
                <span>{t('practice.learningSummary', { count: learning })}</span>
                <span>{t('practice.unseenSummary', { count: unseen })}</span>
              </>
            )}
          </div>
        </div>
      )}
      {!busy && total === 0 && !summary.error && (
        <p className="text-14 text-secondary">
          {t(
            !available
              ? 'offline.serverRequired'
              : canConfigure
                ? 'practice.noMatchingNotes'
                : 'practice.waitingForNotes',
          )}
        </p>
      )}
      {summary.error ? (
        <ErrorState
          message={t(describe(summary.error).key)}
          retryLabel={t('common.retry')}
          onRetry={summary.retry}
        />
      ) : undefined}
      {(busy || canConfigure) && (
        <div className="flex gap-8 [&>button]:min-h-48 [&>button]:px-8">
          {(busy || canResume) && (
            <Button
              variant="quiet"
              className="min-w-0 flex-1 [&>span]:text-primary"
              busy={busy}
              disabled={!available || busy || !!summary.error}
              onClick={() => onOpen('resume')}
            >
              {t(startLabel)}
            </Button>
          )}
          <Button
            variant="quiet"
            className="min-w-48"
            title={t('practice.settings')}
            disabled={!available || busy || !!summary.error}
            onClick={() => onOpen('setup')}
          >
            <SlidersHorizontal size={18} strokeWidth={1.5} aria-hidden="true" />
            <span className={busy || canResume ? 'sr-only sm:not-sr-only' : ''}>
              {t('practice.settings')}
            </span>
          </Button>
        </div>
      )}
    </Card>
  );
}
