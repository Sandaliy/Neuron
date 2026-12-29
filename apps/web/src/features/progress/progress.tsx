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
import { Card } from '../../ui/card';
import { Disclosure } from '../../ui/disclosure';
import { BackLink, PageHeader } from '../../ui/page-header';
import { Segmented } from '../../ui/segmented';
import { Select } from '../../ui/select';
import { EmptyState, ErrorState, SkeletonRows } from '../../ui/states';

import { DayHighlight } from './day-highlight';
import { StudyCalendar } from './study-calendar';

import type { Translate } from '../../i18n/locale';

const pageSize = 25;
const minimumAttempts = 20;

export function ProgressScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const account = useAccount();
  const { server } = useCapabilities();
  const [group, setGroup] = useState<ProgressGroup>('language');
  const [period, setPeriod] = useState<'month' | 'today'>('today');
  const { locale } = useLocale();
  const dates = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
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
        compact
        title={t('progress.title')}
        back={<BackLink label={t('today.title')} onClick={() => void navigate({ to: '/' })} />}
        actions={
          <Button
            variant="text"
            onClick={() =>
              void navigate({ to: '/settings/learning-plan', search: { from: 'progress' } })
            }
          >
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
          {data.days && <StudyCalendar key={data.through} days={data.days} />}
          <section aria-labelledby="progress-activity" className="flex flex-col gap-12">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <h2 id="progress-activity" className="text-17 font-semibold text-primary">
                {t('progress.activity')}
              </h2>
              <div className="min-w-[9rem]">
                <Segmented
                  label={t('progress.activity')}
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: 'today', label: t('today.title') },
                    { value: 'month', label: t('progress.last30') },
                  ]}
                />
              </div>
            </div>
            <Activity
              stats={period === 'month' ? data.activity : data.today}
              dates={
                period === 'month'
                  ? dates.formatRange(new Date(data.since), new Date(data.through))
                  : dates.format(new Date(data.through))
              }
            />
          </section>
          <Workload data={data} />
          <section className="flex min-w-0 flex-col gap-12" aria-labelledby="progress-breakdown">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <h2 id="progress-breakdown" className="text-17 font-semibold text-primary">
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

            {progress.isPlaceholderData ? (
              <SkeletonRows />
            ) : data.breakdown.length ? (
              <ul
                data-g="card"
                className="neu-reveal divide-y divide-subtle rounded-24 border px-20 py-4"
              >
                {data.breakdown.map((row) => (
                  <li key={row.key} className="flex flex-col gap-12 py-16">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4">
                      <span className="min-w-0 break-words text-15 font-medium text-primary">
                        {groupLabel(group, row, t)}
                      </span>
                      <span className="text-14 text-secondary">
                        {t('progress.started', {
                          started: row.startedCards,
                          total: row.activeCards,
                        })}
                      </span>
                    </div>
                    {row.activeCards > 0 && (
                      <span
                        aria-hidden="true"
                        className="h-4 w-full overflow-hidden rounded-full bg-strong"
                      >
                        <span
                          className="block h-full origin-left rounded-full bg-accent transition-transform dur-screen"
                          style={{ transform: `scaleX(${row.startedCards / row.activeCards})` }}
                        />
                      </span>
                    )}
                  </li>
                ))}
              </ul>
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

function useNumber() {
  const { locale } = useLocale();
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return (value: number) =>
    value > 0 && value < 0.05 ? `<${format.format(0.1)}` : format.format(value);
}

function Activity({ dates, stats }: { dates: string; stats: StudyActivity }) {
  const t = useTranslate();
  const format = useNumber();
  return (
    <Card className="flex flex-col gap-16">
      {stats.answers === 0 ? (
        <div className="flex flex-wrap items-baseline justify-between gap-8">
          <p className="text-15 text-primary">{t('progress.noActivity')}</p>
          <p className="text-15 text-secondary">{dates}</p>
        </div>
      ) : (
        <>
          <dl key={dates} className="neu-fade-in grid grid-cols-[1.2fr_1fr_1fr] gap-8">
            <Metric label={t('progress.studyTime')} value={format(stats.minutes)} />
            <Metric
              label={t('progress.reviews')}
              value={format(stats.answers - stats.introduced)}
            />
            <Metric label={t('progress.introduced')} value={format(stats.introduced)} />
          </dl>
          {stats.recallAttempts >= minimumAttempts && (
            <div className="flex items-center justify-between gap-12 text-14 text-secondary">
              <span>{t('progress.recall')}</span>
              <span key={dates} className="neu-fade-in font-semibold tabular-nums text-accent">
                {Math.round((100 * stats.recalled) / stats.recallAttempts)}%
              </span>
            </div>
          )}
          <Disclosure
            quiet
            title={t('progress.reviewDetails')}
            className="-mb-8 border-t border-subtle"
          >
            <div className="flex flex-col gap-8 pb-8 text-15 text-secondary">
              <p>
                {stats.recallAttempts >= minimumAttempts
                  ? t('progress.retentionRate', {
                      percent: Math.round((100 * stats.recalled) / stats.recallAttempts),
                      recalled: stats.recalled,
                      total: stats.recallAttempts,
                    })
                  : t('progress.retentionSample', { count: stats.recallAttempts })}
              </p>
              {stats.answers > stats.timed && <p>{t('progress.missingTime')}</p>}
              <p>{t('progress.totalAnswers', { count: stats.answers })}</p>
            </div>
          </Disclosure>
        </>
      )}
    </Card>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <dt className="order-2 text-13 text-secondary">{label}</dt>
      <dd className="break-words text-24 font-semibold text-primary tabular-nums sm:text-32">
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
  const minutes = useNumber();
  const dates = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const days = data.forecast.slice(0, 7);
  const hasReviews = days.some((day) => day.minutes > 0);
  const [offset, setOffset] = useState(0);
  const currentDay = Math.min(offset, days.length - 1);
  const selected = days[currentDay];
  const { backlog, recallEstimate: recall } = data;
  return (
    <section className="flex flex-col gap-12" aria-label={t('progress.forecast')}>
      <div className="flex items-baseline justify-between gap-8">
        <h2 className="text-17 font-semibold text-primary">{t('progress.forecast')}</h2>
        {selected && hasReviews && (
          <time dateTime={selected.date} className="text-14 text-accent">
            {currentDay === 0 ? t('today.title') : dates.format(new Date(selected.date))}
          </time>
        )}
      </div>
      <Card className="flex flex-col gap-16">
        {selected && hasReviews ? (
          <>
            <div>
              <p className="mb-12 text-14 text-secondary">{t('progress.weekUnit')}</p>
              <div
                role="group"
                aria-label={t('progress.forecastHelp')}
                className="relative -mx-8 grid grid-cols-7"
              >
                <DayHighlight index={currentDay} />
                {days.map((day, index) => {
                  const date = new Date(day.date);
                  const label = t(index === 0 ? 'progress.forecastToday' : 'progress.forecastDay', {
                    date: dates.format(date),
                    review: minutes(day.minutes),
                    plan: minutes(day.plannedMinutes),
                  });
                  return (
                    <button
                      type="button"
                      key={day.date}
                      aria-label={label}
                      aria-pressed={index === currentDay}
                      onClick={() => setOffset(index)}
                      className="relative flex min-h-56 min-w-0 flex-col items-center justify-center gap-4 rounded-12 py-8 text-13 text-secondary hover:text-primary focus-visible:outline-offset-[-2px] aria-pressed:text-accent"
                    >
                      <span>{weekdays.format(date)}</span>
                      <span
                        className={`tabular-nums font-semibold ${day.minutes >= 100 ? 'text-13' : 'text-15'}`}
                      >
                        {day.minutes >= 100 ? Math.round(day.minutes) : minutes(day.minutes)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            <div aria-live="polite" className="border-t border-subtle pt-16">
              <div key={selected.date} className="neu-fade-in flex flex-col gap-12">
                <dl className="grid grid-cols-2 gap-12">
                  <div className="flex flex-col gap-4">
                    <dt className="text-14 text-secondary">{t('progress.estimated')}</dt>
                    <dd className="text-20 font-semibold tabular-nums text-primary">
                      {t('plan.minuteValue', { minutes: minutes(selected.minutes) })}
                    </dd>
                  </div>
                  <div className="flex flex-col gap-4 border-l border-subtle pl-16">
                    <dt className="text-14 text-secondary">
                      {t(currentDay === 0 ? 'progress.leftInPlan' : 'progress.planned')}
                    </dt>
                    <dd className="text-20 font-semibold tabular-nums text-primary">
                      {t('plan.minuteValue', { minutes: minutes(selected.plannedMinutes) })}
                    </dd>
                  </div>
                </dl>
                <p className="text-14 text-primary">
                  {selected.minutes === 0
                    ? t('progress.noDue')
                    : selected.minutes > selected.plannedMinutes
                      ? t('progress.overBudget', {
                          minutes: minutes(selected.minutes - selected.plannedMinutes),
                        })
                      : t('progress.fitsBudget')}
                </p>
              </div>
            </div>
          </>
        ) : (
          <p className="text-15 text-secondary">{t('progress.noForecast')}</p>
        )}
        {(backlog.overdueCards > 0 || backlog.clearedToday > 0 || recall) && (
          <Disclosure
            quiet
            title={t('progress.forecastDetails')}
            className="-mb-8 border-t border-subtle"
          >
            <div className="flex flex-col gap-12 pb-8 text-15 text-secondary">
              {backlog.overdueCards > 0 || backlog.clearedToday > 0 ? (
                <div className="flex flex-col gap-4">
                  <p className="font-medium text-primary">
                    {t('progress.backlogCounts', {
                      count: backlog.overdueCards,
                      minutes: minutes(backlog.minutes),
                      cleared: backlog.clearedToday,
                    })}
                  </p>
                  {backlog.overdueCards > 0 && (
                    <p>
                      {backlog.clearBy
                        ? t('progress.clearBy', { date: dates.format(new Date(backlog.clearBy)) })
                        : t('progress.noClearDate')}
                    </p>
                  )}
                  {backlog.active && <p>{t('progress.backlogPause')}</p>}
                </div>
              ) : null}
              {recall && (
                <p>
                  {t('progress.recallEstimateValue', {
                    date: dates.format(new Date(recall.date)),
                    percent: Math.round(recall.probability * 100),
                    count: recall.cards,
                  })}
                </p>
              )}
            </div>
          </Disclosure>
        )}
      </Card>
    </section>
  );
}
