import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { CalendarDays } from 'lucide-react';
import { useState } from 'react';

import { progressGroupSchema, progressSchema } from '@neuron/shared';
import type { MessageKey, Progress, ProgressGroup, StudyActivity } from '@neuron/shared';

import { useLocale, useTranslate } from '../../i18n/locale';
import { useAccount } from '../../lib/account';
import { describe, request } from '../../lib/api';
import { useCapabilities } from '../../lib/capabilities';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { Disclosure, Fold } from '../../ui/disclosure';
import { BackLink, PageHeader } from '../../ui/page-header';
import { Segmented } from '../../ui/segmented';
import { Select } from '../../ui/select';
import { EmptyState, ErrorState, SkeletonRows } from '../../ui/states';

import { DayHighlight } from './day-highlight';

import type { Translate } from '../../i18n/locale';

const pageSize = 25;
const minimumAttempts = 20;

export function ProgressScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const account = useAccount();
  const { server } = useCapabilities();
  const [group, setGroup] = useState<ProgressGroup>('language');
  const [period, setPeriod] = useState<'month' | 'today'>('month');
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
        title={t('progress.title')}
        back={<BackLink label={t('today.title')} onClick={() => void navigate({ to: '/' })} />}
        actions={
          <Button
            variant="text"
            onClick={() =>
              void navigate({ to: '/settings/learning-plan', search: { from: 'progress' } })
            }
          >
            <CalendarDays size={16} strokeWidth={1.5} aria-hidden="true" />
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
          <section aria-labelledby="progress-activity" className="flex flex-col gap-12">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <h2 id="progress-activity" className="text-20 font-semibold text-primary">
                {t('progress.activity')}
              </h2>
              <div className="min-w-[9rem]">
                <Segmented
                  label={t('progress.activity')}
                  value={period}
                  onChange={setPeriod}
                  options={[
                    { value: 'month', label: t('progress.last30') },
                    { value: 'today', label: t('today.title') },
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
              days={data.days}
              month={period === 'month'}
            />
          </section>
          <Workload data={data} />
          <section className="flex min-w-0 flex-col gap-12" aria-labelledby="progress-breakdown">
            <div className="flex flex-wrap items-center justify-between gap-8">
              <h2 id="progress-breakdown" className="text-20 font-semibold text-primary">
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

function useMinutes() {
  const { locale } = useLocale();
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return (value: number) => format.format(value);
}

function Activity({
  dates,
  stats,
  days,
  month,
}: {
  dates: string;
  stats: StudyActivity;
  days: Progress['days'];
  month: boolean;
}) {
  const t = useTranslate();
  const minutes = useMinutes();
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
            <Metric label={t('progress.studyTime')} value={minutes(stats.minutes)} />
            <Metric
              label={t('progress.reviews')}
              value={minutes(stats.answers - stats.introduced)}
            />
            <Metric label={t('progress.introduced')} value={minutes(stats.introduced)} />
          </dl>
          {days && (
            <Fold open={month}>
              <div className="mb-8 flex justify-between gap-8 text-13 text-secondary">
                <span>{t('progress.answersByDay')}</span>
                <span>{dates}</span>
              </div>
              <ActivityBars days={days} />
            </Fold>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-12 gap-y-4 text-14 text-secondary">
            {month && days ? (
              <p className="text-accent">
                {t('progress.daysActive', { count: days.filter((day) => day.answers > 0).length })}
              </p>
            ) : (
              <p>{dates}</p>
            )}
          </div>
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
              {month && days && <ActivityCalendar days={days} />}
            </div>
          </Disclosure>
        </>
      )}
    </Card>
  );
}

function ActivityBars({ days }: { days: NonNullable<Progress['days']> }) {
  const t = useTranslate();
  const { locale } = useLocale();
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const peak = Math.max(1, ...days.map(({ answers }) => answers));
  return (
    <div role="img" aria-label={t('progress.answersByDay')} className="flex h-56 items-end gap-4">
      {days.map((day) => (
        <span
          key={day.date}
          title={t('progress.calendarDay', {
            date: date.format(new Date(day.date)),
            count: day.answers,
          })}
          className={`min-h-4 flex-1 rounded-full ${day.answers ? 'bg-accent' : 'bg-strong'}`}
          style={{ height: `${(day.answers / peak) * 100}%` }}
        />
      ))}
    </div>
  );
}

function ActivityCalendar({ days }: { days: NonNullable<Progress['days']> }) {
  const t = useTranslate();
  const { locale } = useLocale();
  const shortDay = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const offset = (new Date(days[0]!.date).getUTCDay() + 6) % 7;
  return (
    <div className="grid grid-cols-7 gap-4 text-center text-14" aria-label={t('progress.last30')}>
      {Array.from({ length: 7 }, (_, index) => (
        <span aria-hidden="true" className="text-secondary" key={index}>
          {shortDay.format(Date.UTC(2024, 0, 1 + index))}
        </span>
      ))}
      {days.map((day, index) => {
        const label = t('progress.calendarDay', {
          date: date.format(new Date(day.date)),
          count: day.answers,
        });
        const tone = day.answers
          ? 'bg-fill-accent-quiet font-semibold text-accent'
          : 'bg-sunken text-secondary';
        return (
          <span
            key={day.date}
            title={label}
            style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
            className={`rounded-8 py-4 tabular-nums ${tone}`}
          >
            <span aria-hidden="true">{Number(day.date.slice(-2))}</span>
            <span className="sr-only">{label}</span>
          </span>
        );
      })}
    </div>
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
  const minutes = useMinutes();
  const dates = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const days = data.forecast.slice(0, 7);
  const hasReviews = days.some((day) => day.minutes > 0);
  const max = Math.max(1, ...days.flatMap((day) => [day.minutes, day.plannedMinutes]));
  const [offset, setOffset] = useState(0);
  const currentDay = Math.min(offset, days.length - 1);
  const selected = days[currentDay];
  const { backlog, recallEstimate: recall } = data;
  return (
    <section className="flex flex-col gap-12" aria-label={t('progress.forecast')}>
      <div className="flex items-baseline justify-between gap-8">
        <h2 className="text-20 font-semibold text-primary">{t('progress.forecast')}</h2>
        {selected && hasReviews && (
          <time dateTime={selected.date} className="text-14 text-accent">
            {currentDay === 0 ? t('today.title') : dates.format(new Date(selected.date))}
          </time>
        )}
      </div>
      <Card className="flex flex-col gap-16">
        {selected && hasReviews ? (
          <>
            <div aria-live="polite" className="flex flex-col gap-12">
              <dl key={selected.date} className="neu-fade-in grid grid-cols-2 gap-12">
                <div className="flex flex-col gap-4">
                  <dt className="flex items-center gap-8 text-13 text-secondary">
                    <span aria-hidden="true" className="size-8 shrink-0 bg-accent" />
                    {t('progress.estimated')}
                  </dt>
                  <dd className="text-20 font-semibold tabular-nums text-primary">
                    {t('plan.minuteValue', { minutes: minutes(selected.minutes) })}
                  </dd>
                </div>
                <div className="flex flex-col gap-4 border-l border-subtle pl-12">
                  <dt className="flex items-center gap-8 text-13 text-secondary">
                    <span
                      aria-hidden="true"
                      className="size-8 shrink-0 border border-secondary bg-fill-neutral"
                    />
                    {t(currentDay === 0 ? 'progress.leftInPlan' : 'progress.planned')}
                  </dt>
                  <dd className="text-20 font-semibold tabular-nums text-primary">
                    {t('plan.minuteValue', { minutes: minutes(selected.plannedMinutes) })}
                  </dd>
                </div>
              </dl>
            </div>
            <div
              role="group"
              aria-label={t('progress.forecastHelp')}
              className="relative -mx-8 grid grid-cols-7"
            >
              <DayHighlight index={currentDay} />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-8 h-96 border-b border-subtle"
              >
                <span className="absolute inset-x-0 top-1/2 border-t border-subtle" />
              </span>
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
                    className="relative flex min-w-0 flex-col items-center gap-8 rounded-12 py-8 text-13 text-secondary hover:text-primary focus-visible:outline-offset-[-2px] aria-pressed:font-semibold aria-pressed:text-accent"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-96 w-full items-end justify-center gap-4 px-4"
                    >
                      <span
                        className="w-full max-w-12 rounded-t-[4px] bg-accent"
                        style={{ height: `${(100 * day.minutes) / max}%` }}
                      />
                      <span
                        className={`w-full max-w-12 rounded-t-[4px] border border-b-0 border-secondary bg-fill-neutral ${day.plannedMinutes === 0 ? 'invisible' : ''}`}
                        style={{ height: `${(100 * day.plannedMinutes) / max}%` }}
                      />
                    </span>
                    <span aria-hidden="true">{weekdays.format(date)}</span>
                  </button>
                );
              })}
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
