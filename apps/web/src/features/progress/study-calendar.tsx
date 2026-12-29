import { CalendarDays, Check, Flame } from 'lucide-react';
import { useRef, useState } from 'react';

import type { Progress } from '@neuron/shared';

import { useLocale, useTranslate } from '../../i18n/locale';
import { Card } from '../../ui/card';
import { Disclosure } from '../../ui/disclosure';

type Days = NonNullable<Progress['days']>;

/** The report ends at the account's current study day. It can still be completed. */
export function studyStreak(days: Days) {
  const studiedToday = Boolean(days.at(-1)?.answers);
  let length = 0;
  let best = 0;
  let active = 0;
  for (const [index, day] of days.entries()) {
    if (day.answers) {
      active++;
      length++;
      best = Math.max(best, length);
    } else if (index !== days.length - 1) length = 0;
  }
  const goals = [3, 7, 14, 21, 30];
  const goal = goals.find((target) => target > length || (studiedToday && target === length)) ?? 30;
  // A streak touching the start of the report may have begun even earlier.
  const atWindowEdge = length === days.length - (studiedToday ? 0 : 1);
  return { length, goal, best, active, studiedToday, atWindowEdge };
}

export function StudyCalendar({ days }: { days: Days }) {
  const t = useTranslate();
  const { locale } = useLocale();
  const [picked, setPicked] = useState<string>();
  const grid = useRef<HTMLDivElement>(null);
  const last = days.at(-1)!;
  const selected = days.find((day) => day.date === picked) ?? last;
  const { length, goal, best, active, studiedToday, atWindowEdge } = studyStreak(days);
  const weekdays = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const dates = new Intl.DateTimeFormat(locale, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const offset = (new Date(days[0]!.date).getUTCDay() + 6) % 7;
  const reached = length === goal;
  const cue = !length
    ? t('progress.startStreak')
    : !studiedToday
      ? t('progress.continueStreak')
      : reached
        ? t('progress.reached', { count: goal })
        : t('progress.nextGoal', { count: goal });
  return (
    <Card className="flex flex-col gap-16">
      <div className="flex items-center gap-16">
        <div
          aria-hidden="true"
          className="relative grid size-56 shrink-0 place-items-center text-accent"
        >
          <svg
            viewBox="0 0 64 64"
            className="absolute inset-0 size-full -rotate-90"
            fill="none"
            strokeWidth="5"
          >
            <circle cx="32" cy="32" r="28" stroke="currentColor" opacity=".14" />
            {length > 0 && (
              <circle
                cx="32"
                cy="32"
                r="28"
                stroke="currentColor"
                pathLength="1"
                strokeLinecap="round"
                strokeDasharray="1"
                strokeDashoffset={1 - length / goal}
                className="neu-streak-ring"
              />
            )}
          </svg>
          <Flame size={28} strokeWidth={1.75} fill={reached ? 'currentColor' : 'none'} />
        </div>
        <div className="min-w-0">
          <h2 className="text-24 font-semibold tracking-tight text-primary max-[359px]:text-20">
            {atWindowEdge
              ? t('progress.fullStreak', { count: length })
              : length
                ? t('progress.streak', { count: length })
                : t('progress.newStreak')}
          </h2>
          <p className="mt-4 text-14 text-secondary">{cue}</p>
        </div>
      </div>
      <ol aria-label={t('progress.lastWeek')} className="grid grid-cols-7 gap-4 max-[359px]:-mx-8">
        {days.slice(-7).map((day) => {
          const date = new Date(day.date);
          return (
            <li key={day.date} className="flex flex-col items-center gap-8">
              <span
                className={`text-13 ${day === last ? 'font-semibold text-primary' : 'text-secondary'}`}
                aria-hidden="true"
              >
                {day === last ? t('today.title') : weekdays.format(date)}
              </span>
              <span
                className={`grid size-32 place-items-center rounded-full text-14 tabular-nums ${day.answers ? 'bg-fill-accent text-on-accent' : day === last ? 'border border-accent text-accent' : 'bg-sunken text-secondary'}`}
                aria-hidden="true"
              >
                {day.answers ? <Check size={17} strokeWidth={2.25} /> : date.getUTCDate()}
              </span>
              <span className="sr-only">
                {t(day.answers === 1 ? 'progress.oneAnswer' : 'progress.calendarDay', {
                  date: dates.format(date),
                  count: day.answers,
                })}
              </span>
            </li>
          );
        })}
      </ol>
      <Disclosure
        title={t('progress.calendar')}
        leading={
          <CalendarDays
            size={16}
            aria-hidden="true"
            className="text-secondary max-[359px]:hidden"
          />
        }
        detail={
          <span className="text-13 text-secondary">
            {t('progress.daysActive', { count: active })}
          </span>
        }
        className="-mb-8 border-t border-subtle pt-8 [&>button]:gap-8"
      >
        <div>
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <p className="text-14 font-semibold text-primary">{t('progress.answersByDay')}</p>
            <p className="text-13 text-secondary">
              {dates.formatRange(new Date(days[0]!.date), new Date(last.date))}
            </p>
          </div>
          <div
            ref={grid}
            role="group"
            aria-label={t('progress.answersByDay')}
            className="mt-12 grid grid-cols-7 gap-x-4 gap-y-4 text-center text-14"
          >
            {Array.from({ length: 7 }, (_, index) => (
              <span aria-hidden="true" className="pb-4 text-13 text-secondary" key={index}>
                {weekdays.format(Date.UTC(2024, 0, 1 + index))}
              </span>
            ))}
            {days.map((day, index) => {
              const date = new Date(day.date);
              const label = t(day.answers === 1 ? 'progress.oneAnswer' : 'progress.calendarDay', {
                date: dates.format(date),
                count: day.answers,
              });
              return (
                <button
                  type="button"
                  key={day.date}
                  aria-label={label}
                  title={label}
                  aria-pressed={selected === day}
                  aria-current={day === last ? 'date' : undefined}
                  tabIndex={selected === day ? 0 : -1}
                  onClick={() => setPicked(day.date)}
                  onKeyDown={(event) => {
                    const moves: Record<string, number> = {
                      ArrowRight: index + 1,
                      ArrowLeft: index - 1,
                      ArrowUp: index - 7,
                      ArrowDown: index + 7,
                      Home: 0,
                      End: days.length - 1,
                    };
                    const next = moves[event.key];
                    if (next === undefined) return;
                    event.preventDefault();
                    const target = days[next];
                    if (!target) return;
                    setPicked(target.date);
                    grid.current?.querySelectorAll('button')[next]?.focus();
                  }}
                  style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
                  className={`relative flex min-h-44 min-w-0 items-center justify-center rounded-12 border border-transparent tabular-nums transition-colors dur-control focus-visible:outline-offset-[-2px] ${day.answers ? 'bg-fill-accent-quiet font-semibold text-accent aria-pressed:bg-fill-accent aria-pressed:text-on-accent' : 'text-secondary hover:bg-raised aria-pressed:border-accent aria-pressed:text-accent'}`}
                >
                  {date.getUTCDate()}
                  {day === last && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-4 size-4 rounded-full bg-current"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="mt-12 flex flex-wrap items-baseline justify-between gap-8 text-13 text-secondary">
            <span aria-live="polite" className="text-14 text-primary">
              <span key={selected.date} className="neu-fade-in">
                {t(selected.answers === 1 ? 'progress.oneAnswer' : 'progress.calendarDay', {
                  date:
                    selected === last ? t('today.title') : dates.format(new Date(selected.date)),
                  count: selected.answers,
                })}
              </span>
            </span>
            {best > 0 && (
              <span>
                {best === 1 ? t('progress.bestOne') : t('progress.best', { count: best })}
              </span>
            )}
          </div>
        </div>
      </Disclosure>
    </Card>
  );
}
