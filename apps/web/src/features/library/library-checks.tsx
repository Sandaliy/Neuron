import { useNavigate, useRouter, useRouterState } from '@tanstack/react-router';
import { Copy, ListChecks, RotateCcw } from 'lucide-react';

import type { DeckNode, MessageKey } from '@neuron/shared';

import { useTranslate } from '../../i18n/locale';
import { findDeck, useDeckTree } from '../../lib/decks';
import { accountEpoch, useOffline } from '../../lib/offline';
import { BackLink, PageHeader } from '../../ui/page-header';
import { RowChevron } from '../../ui/row';

const CHECKS = [
  {
    to: '/library/duplicates',
    title: 'duplicates.title',
    subtitle: 'checks.duplicates',
    Icon: Copy,
  },
  { to: '/library/quality', title: 'quality.title', subtitle: 'checks.quality', Icon: ListChecks },
  {
    to: '/library/slipping',
    title: 'problems.title',
    subtitle: 'checks.slipping',
    Icon: RotateCcw,
  },
] as const satisfies readonly {
  to: string;
  title: MessageKey;
  subtitle: MessageKey;
  Icon: typeof Copy;
}[];

/**
 * The three checks, each with one line on what it looks for.
 *
 * None of them changes anything by itself. Each lists Notes or Cards worth a
 * look and opens them in the editor, so they live one step away from the
 * Library rather than on it.
 */
export function LibraryChecksScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const offline = useOffline();
  return (
    <section data-screen="" className="flex flex-col gap-20">
      <PageHeader
        compact
        title={t('checks.title')}
        back={
          <BackLink label={t('library.title')} onClick={() => void navigate({ to: '/library' })} />
        }
      />
      <p className="text-15 leading-read text-secondary">{t('checks.hint')}</p>
      <div className="grid gap-16">
        {CHECKS.map((check) => (
          <button
            key={check.to}
            type="button"
            data-row=""
            data-g="card"
            className="flex min-h-0 flex-col gap-12 rounded-24 border p-20 text-left hover:bg-raised"
            onClick={() =>
              void navigate({
                to: check.to,
                state: { checksOrigin: { accountId: offline.accountId, visit: accountEpoch() } },
              })
            }
          >
            <span className="flex w-full items-center gap-12">
              <span className="grid size-40 shrink-0 place-items-center rounded-12 bg-fill-accent-quiet text-accent">
                <check.Icon size={20} strokeWidth={1.75} aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1 text-17 font-semibold text-primary">
                {t(check.title)}
              </span>
              <RowChevron />
            </span>
            <span className="text-15 leading-read text-secondary">{t(check.subtitle)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

/**
 * Back for a check screen: to the Checks list it was opened from, to the Deck
 * whose menu opened it, or to Checks when it was opened by its address.
 */
export function CheckBack({ deckId }: { readonly deckId?: string | undefined }) {
  const t = useTranslate();
  const router = useRouter();
  const navigate = useNavigate();
  const offline = useOffline();
  const tree = useDeckTree();
  const origin = useRouterState({ select: (state) => state.location.state.checksOrigin });
  const fromChecks = origin?.accountId === offline.accountId && origin.visit === accountEpoch();
  const deck: DeckNode | undefined =
    !fromChecks && deckId ? findDeck(tree.data ?? [], deckId) : undefined;
  if (deck)
    return (
      <BackLink
        label={deck.name}
        onClick={() => void navigate({ to: '/notes', search: { deckId: deck.id } })}
      />
    );
  return (
    <BackLink
      label={t('checks.title')}
      onClick={() =>
        fromChecks ? router.history.back() : void navigate({ to: '/library/checks' })
      }
    />
  );
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    checksOrigin?: { accountId: string | null; visit: number };
  }
}
