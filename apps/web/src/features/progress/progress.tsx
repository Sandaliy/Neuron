import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';

import { progressGroupSchema, progressSchema } from '@neuron/shared';
import type { MessageKey, Progress, ProgressGroup, StudyActivity } from '@neuron/shared';

import { useLocale, useTranslate } from '../../i18n/locale';
import { useAccount } from '../../lib/account';
import { describe, request } from '../../lib/api';
import { useCapabilities } from '../../lib/capabilities';
import { Button } from '../../ui/button';
import { Card, RowGroup } from '../../ui/card';
import { BackLink, PageHeader } from '../../ui/page-header';
import { Row } from '../../ui/row';
import { Select } from '../../ui/select';
import { EmptyState, ErrorState, SkeletonRows } from '../../ui/states';

import type { Translate } from '../../i18n/locale';

const pageSize = 25;
const minimumAttempts = 20;

export function ProgressScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const account = useAccount();
  const { server } = useCapabilities();
  const [group, setGroup] = useState<ProgressGroup>('language');
  const [offset, setOffset] = useState(0);
  const progress = useQuery({
    queryKey: ['study-progress', account.data?.id, account.data?.revision, group, offset],
    enabled: server && !!account.data,
    queryFn: async ({ signal }) =>
      progressSchema.parse(
        await request(`/study/progress?group=${group}&offset=${offset}`, { signal }),
      ),
    retry: false,
    staleTime: 30_000,
    placeholderData: (previous, query) =>
      query?.queryKey[1] === account.data?.id ? previous : undefined,
  });
  const data = progress.data;
  return (
    <section data-screen="" className="flex flex-col gap-24">
      <PageHeader
        title={t('progress.title')}
        back={<BackLink label={t('today.title')} onClick={() => void navigate({ to: '/' })} />}
        actions={
          <Button variant="text" onClick={() => void navigate({ to: '/settings/learning-plan' })}>
            {t('progress.planLink')}
          </Button>
        }
      />
      {!server ? (
        <EmptyState title={t('progress.onlineTitle')} description={t('progress.online')} />
      ) : progress.isError ? (
        <ErrorState
          message={t(describe(progress.error).key)}
          retryLabel={t('common.retry')}
          onRetry={() => void progress.refetch()}
        />
      ) : !data ? (
        <SkeletonRows rows={5} />
      ) : (
        <>
          <Activity
            title={t('progress.last30')}
            detail={t('progress.studyDates', { since: data.since, through: data.through })}
            stats={data.activity}
          />
          <Activity title={t('today.title')} stats={data.today} />
          <Workload data={data} />
          <section className="flex min-w-0 flex-col gap-12" aria-labelledby="progress-breakdown">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <h2 id="progress-breakdown" className="text-20 text-primary">
                {t('progress.breakdown')}
              </h2>
              <Select
                aria-label={t('progress.group')}
                value={group}
                onChange={(event) => {
                  setGroup(progressGroupSchema.parse(event.currentTarget.value));
                  setOffset(0);
                }}
              >
                {progressGroupSchema.options.map((option) => (
                  <option key={option} value={option}>
                    {t(`progress.group.${option}`)}
                  </option>
                ))}
              </Select>
            </div>
            <p className="text-13 text-secondary">{t('progress.currentGroups')}</p>
            {progress.isPlaceholderData ? (
              <SkeletonRows />
            ) : data.breakdown.length ? (
              <RowGroup>
                {data.breakdown.map((row) => (
                  <Row
                    key={row.key}
                    standalone={false}
                    title={<span className="break-words">{groupLabel(group, row, t)}</span>}
                    subtitle={
                      <span className="flex flex-col gap-4">
                        <span>
                          {t('progress.groupActivity', {
                            answers: row.activity.answers,
                            introduced: row.activity.introduced,
                            minutes: minutes(row.activity.minutes),
                          })}
                        </span>
                        <span>
                          {t('progress.started', {
                            started: row.startedCards,
                            total: row.activeCards,
                          })}{' '}
                          · {retention(row.activity, t)}
                        </span>
                      </span>
                    }
                  />
                ))}
              </RowGroup>
            ) : (
              <EmptyState
                title={t('progress.noGroupsTitle')}
                description={t('progress.noGroups')}
              />
            )}
            {!progress.isPlaceholderData && (offset || data.nextOffset !== null) ? (
              <nav className="flex flex-wrap gap-12" aria-label={t('progress.pages')}>
                {offset > 0 ? (
                  <Button variant="quiet" onClick={() => setOffset(Math.max(0, offset - pageSize))}>
                    {t('progress.previous')}
                  </Button>
                ) : null}
                {data.nextOffset !== null ? (
                  <Button variant="quiet" onClick={() => setOffset(data.nextOffset ?? 0)}>
                    {t('progress.next')}
                  </Button>
                ) : null}
              </nav>
            ) : null}
          </section>
        </>
      )}
    </section>
  );
}

function minutes(value: number) {
  return Math.round(value * 10) / 10;
}

function retention(stats: StudyActivity, t: Translate) {
  if (stats.recallAttempts < minimumAttempts)
    return t('progress.retentionSample', { count: stats.recallAttempts });
  return t('progress.retentionRate', {
    percent: Math.round((100 * stats.recalled) / stats.recallAttempts),
    recalled: stats.recalled,
    total: stats.recallAttempts,
  });
}

function Activity({
  title,
  detail,
  stats,
}: {
  title: string;
  detail?: string;
  stats: StudyActivity;
}) {
  const t = useTranslate();
  return (
    <Card className="flex flex-col gap-12">
      <div>
        <h2 className="text-20 text-primary">{title}</h2>
        {detail ? <p className="text-13 text-secondary">{detail}</p> : null}
      </div>
      <dl className="grid grid-cols-3 gap-8">
        <Metric label={t('progress.studyTime')} value={minutes(stats.minutes)} />
        <Metric label={t('progress.reviews')} value={stats.answers - stats.introduced} />
        <Metric label={t('progress.introduced')} value={stats.introduced} />
      </dl>
      <p className="text-14 text-secondary">{retention(stats, t)}</p>
      {stats.answers > stats.timed ? (
        <p className="text-13 text-secondary">{t('progress.missingTime')}</p>
      ) : null}
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <dt className="min-h-36 text-13 text-secondary">{label}</dt>
      <dd data-numeric="" className="text-24 text-primary">
        {value}
      </dd>
    </div>
  );
}

function groupLabel(group: ProgressGroup, row: Progress['breakdown'][number], t: Translate) {
  if (row.label === null) return t(`progress.unknown.${group}`);
  switch (group) {
    case 'language':
      return t(`lang.${row.label}` as MessageKey);
    case 'type':
      return t(`note.type.${row.label}` as MessageKey);
    case 'direction':
      return t(`study.direction.${row.label}` as MessageKey);
    case 'wave':
      return t('progress.wave', { deck: row.label, wave: row.wave ?? 0 });
    default:
      return row.label;
  }
}

export function Workload({
  data,
}: {
  data: Pick<Progress, 'forecast' | 'backlog' | 'recallEstimate'>;
}) {
  const t = useTranslate();
  const { locale } = useLocale();
  const dates = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const dateOf = (date: string) => dates.format(new Date(date));
  const max = Math.max(1, ...data.forecast.flatMap((day) => [day.minutes, day.plannedMinutes]));
  const backlog = data.backlog;
  const recall = data.recallEstimate;
  return (
    <Card className="flex flex-col gap-16">
      <div className="flex flex-col gap-4">
        <h2 className="text-20 text-primary">{t('progress.forecast')}</h2>
        <p className="text-13 text-secondary">{t('progress.forecastHelp')}</p>
      </div>
      <table className="w-full table-fixed text-left text-13 text-secondary">
        <thead>
          <tr>
            <th scope="col" className="w-1/3 pb-8 font-medium">
              {t('progress.day')}
            </th>
            <th scope="col" className="pb-8 font-medium">
              {t('progress.dueMinutes')}
            </th>
            <th scope="col" className="pb-8 pl-8 font-medium">
              {t('progress.planMinutes')}
            </th>
          </tr>
        </thead>
        <tbody>
          {data.forecast.slice(0, 7).map((day) => (
            <tr key={day.date} className="border-t border-subtle">
              <th scope="row" className="py-8 pr-8 font-medium">
                <time dateTime={day.date}>{dateOf(day.date)}</time>
              </th>
              <td className="py-8">
                <span data-numeric="" className="text-primary">
                  {minutes(day.minutes)}
                </span>
                <div
                  aria-hidden="true"
                  className="h-4 rounded-full bg-fill-accent"
                  style={{ width: `${(100 * day.minutes) / max}%` }}
                />
              </td>
              <td className="py-8 pl-8" data-numeric="">
                {minutes(day.plannedMinutes)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {backlog.overdueCards || backlog.clearedToday ? (
        <section className="flex flex-col gap-4 border-t border-subtle pt-12">
          <h3 className="text-17 text-primary">{t('progress.backlog')}</h3>
          <p className="text-14 text-secondary">
            {t('progress.backlogCounts', {
              count: backlog.overdueCards,
              minutes: minutes(backlog.minutes),
              cleared: backlog.clearedToday,
            })}
          </p>
          {backlog.overdueCards > 0 ? (
            <p className="text-13 text-secondary">
              {backlog.clearBy
                ? t('progress.clearBy', { date: dateOf(backlog.clearBy) })
                : t('progress.noClearDate')}
              {backlog.active ? ` ${t('progress.backlogPause')}` : ''}
            </p>
          ) : null}
        </section>
      ) : null}
      {recall ? (
        <section className="flex flex-col gap-4 border-t border-subtle pt-12">
          <h3 className="text-17 text-primary">{t('progress.recallEstimate')}</h3>
          <p className="text-14 text-secondary">
            {t('progress.recallEstimateValue', {
              date: dateOf(recall.date),
              percent: Math.round(recall.probability * 100),
              count: recall.cards,
            })}
          </p>
        </section>
      ) : null}
    </Card>
  );
}
