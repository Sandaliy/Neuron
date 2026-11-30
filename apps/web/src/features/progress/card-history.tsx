import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { cardHistorySchema } from '@neuron/shared';
import type { Card } from '@neuron/shared';

import { useLocale, useTranslate } from '../../i18n/locale';
import { useAccount } from '../../lib/account';
import { describe, request } from '../../lib/api';
import { useCapabilities } from '../../lib/capabilities';
import { Button } from '../../ui/button';
import { RowGroup } from '../../ui/card';
import { Disclosure } from '../../ui/disclosure';
import { Row } from '../../ui/row';
import { Select } from '../../ui/select';
import { ErrorState, SkeletonRows } from '../../ui/states';

const pageSize = 30;

export function CardHistory({ cards }: { cards: readonly Card[] }) {
  const t = useTranslate();
  const [open, setOpen] = useState(false);
  return (
    <Disclosure title={t('history.title')} quiet open={open} onOpenChange={setOpen}>
      {open ? <HistoryContent cards={cards} /> : null}
    </Disclosure>
  );
}

function HistoryContent({ cards }: { cards: readonly Card[] }) {
  const t = useTranslate();
  const { locale } = useLocale();
  const { server } = useCapabilities();
  const account = useAccount().data;
  const [selectedCard, setSelectedCard] = useState('');
  const [offset, setOffset] = useState(0);
  const card = cards.find(({ id }) => id === selectedCard) ?? cards[0];
  const history = useQuery({
    queryKey: ['card-history', account?.id, account?.revision, card?.id, offset],
    enabled: !!account && !!card && server,
    retry: false,
    queryFn: async ({ signal }) =>
      cardHistorySchema.parse(
        await request(`/study/history/${encodeURIComponent(card!.id)}?offset=${offset}`, {
          signal,
        }),
      ),
  });
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: account?.timezone ?? 'UTC',
  });
  if (!server)
    return (
      <p role="status" className="text-14 text-secondary">
        {t('history.online')}
      </p>
    );
  const data = history.data;
  return (
    <div className="flex min-w-0 flex-col gap-12">
      {cards.length > 1 ? (
        <Select
          aria-label={t('history.card')}
          value={card?.id}
          onChange={(event) => {
            setSelectedCard(event.currentTarget.value);
            setOffset(0);
          }}
        >
          {cards.map(({ id, direction, slot }) => (
            <option key={id} value={id}>
              {t(`study.direction.${direction}`)}
              {direction === 'cloze' ? ` · ${slot}` : ''}
            </option>
          ))}
        </Select>
      ) : null}
      {history.isError ? (
        <ErrorState
          message={t(describe(history.error).key)}
          retryLabel={t('common.retry')}
          onRetry={() => void history.refetch()}
        />
      ) : data ? (
        <>
          <p className="text-14 text-secondary">
            {t('history.status', {
              due: date.format(new Date(data.card.due)),
              lapses: data.card.lapses,
            })}
          </p>
          {data.history.length ? (
            <RowGroup>
              {data.history.map((event) => (
                <Row
                  key={event.id}
                  standalone={false}
                  title={
                    event.kind === 'answer'
                      ? t(`study.${event.rating}`)
                      : event.kind === 'undone'
                        ? t('history.undone', { rating: t(`study.${event.rating}`) })
                        : t(`history.${event.kind}`)
                  }
                  subtitle={
                    <span className="flex flex-col gap-4">
                      <time dateTime={event.at}>{date.format(new Date(event.at))}</time>
                      {event.kind === 'answer' ? (
                        <span>
                          {t('history.placedDue', { due: date.format(new Date(event.dueAfter)) })}
                        </span>
                      ) : null}
                    </span>
                  }
                />
              ))}
            </RowGroup>
          ) : (
            <p className="text-14 text-secondary">{t('history.empty')}</p>
          )}
          {offset || data.hasMore ? (
            <div className="flex flex-wrap gap-12">
              {offset > 0 ? (
                <Button variant="quiet" onClick={() => setOffset(Math.max(0, offset - pageSize))}>
                  {t('history.newer')}
                </Button>
              ) : null}
              {data.hasMore ? (
                <Button variant="quiet" onClick={() => setOffset(offset + pageSize)}>
                  {t('history.older')}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      ) : (
        <SkeletonRows rows={2} />
      )}
    </div>
  );
}
