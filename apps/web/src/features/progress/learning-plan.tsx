import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useBlocker, useNavigate, useSearch } from '@tanstack/react-router';
import { Minus, Plus } from 'lucide-react';
import { useId, useMemo, useState } from 'react';

import {
  LANGUAGE_CODES,
  learningPlanOf,
  learningPlanSchema,
  targetLanguagesByDeck,
} from '@neuron/shared';
import type { LanguageCode, LearningPlan, Me } from '@neuron/shared';

import { useLocale, useTranslate } from '../../i18n/locale';
import { ACCOUNT_KEY, useAccount } from '../../lib/account';
import { describe, request } from '../../lib/api';
import { hasServerAuthority, useCapabilities } from '../../lib/capabilities';
import { flatten, useDeckTree } from '../../lib/decks';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { Dialog, DialogFooter } from '../../ui/dialog';
import { Input } from '../../ui/input';
import { BackLink, PageHeader } from '../../ui/page-header';
import { Range } from '../../ui/range';
import { Segmented } from '../../ui/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states';
import { Switch } from '../../ui/switch';
import { useToast } from '../../ui/toast';

import { DayHighlight } from './day-highlight';

import type { ReactNode } from 'react';

const weekdays = [1, 2, 3, 4, 5, 6, 0] as const;
type Weekday = (typeof weekdays)[number];

export function LearningPlanScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const account = useAccount();
  const tree = useDeckTree();
  const [day, setDay] = useState<Weekday>(1);
  const { from } = useSearch({ from: '/app/settings/learning-plan' });
  const { languages, hasUnspecifiedDecks } = useMemo(() => {
    const rows = flatten(tree.data ?? []);
    const resolved = targetLanguagesByDeck(rows, account.data?.settings.targetLanguage);
    const used = new Set(
      rows.filter((row) => row.kind === 'deck').map((row) => resolved.get(row.id)),
    );
    return {
      languages: LANGUAGE_CODES.filter((code) => used.has(code)),
      hasUnspecifiedDecks: used.has(undefined),
    };
  }, [tree.data, account.data?.settings.targetLanguage]);
  const current =
    account.data && learningPlanOf(account.data.settings, account.data.languageShares);
  const back = (
    <BackLink
      label={t(from === 'progress' ? 'progress.title' : 'settings.title')}
      onClick={() => void navigate({ to: from === 'progress' ? '/progress' : '/settings' })}
    />
  );
  return (
    <section data-screen="" className="flex flex-col gap-24">
      {current && account.data && tree.data && !tree.isError ? (
        <PlanForm
          key={`${account.data.id}:${JSON.stringify(current)}:${languages.join()}`}
          back={back}
          day={day}
          setDay={setDay}
          languages={languages}
          hasUnspecifiedDecks={hasUnspecifiedDecks}
          current={current}
          accountId={account.data.id}
        />
      ) : account.isError || tree.isError ? (
        <>
          <PageHeader title={t('plan.title')} back={back} />
          <ErrorState
            message={t(describe(account.error ?? tree.error).key)}
            retryLabel={t('common.retry')}
            onRetry={() => void (tree.isError ? tree.refetch() : account.refetch())}
          />
        </>
      ) : (
        <>
          <PageHeader title={t('plan.title')} back={back} />
          <SkeletonRows />
        </>
      )}
    </section>
  );
}

function PlanForm({
  current,
  day,
  setDay,
  back,
  accountId,
  languages,
  hasUnspecifiedDecks,
}: {
  back: ReactNode;
  day: Weekday;
  setDay: (day: Weekday) => void;
  languages: LanguageCode[];
  hasUnspecifiedDecks: boolean;
  current: LearningPlan;
  accountId: string;
}) {
  const t = useTranslate();
  const client = useQueryClient();
  const toast = useToast();
  const { server } = useCapabilities();
  const { locale } = useLocale();
  const dayLabels = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
  const numeric = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const carryId = useId();
  const carryHintId = useId();
  const minutesId = useId();
  const [minutes, setMinutes] = useState(() => current.minutesByWeekday.map(String));
  const dayGroup = day === 0 || day === 6 ? [6, 0] : [1, 2, 3, 4, 5];
  const selectedMinutes = minutes[day] ?? '';
  const validDays = minutes.map(
    (value) =>
      value !== '' &&
      learningPlanSchema.shape.minutesByWeekday.element.safeParse(Number(value)).success,
  );
  const validMinutes = validDays[day];
  const invalidDay = weekdays.find((index) => !validDays[index]);
  const weeklyTotal = minutes.reduce((sum, value) => sum + Number(value), 0);
  const [carry, setCarry] = useState(current.allowCarryOver);
  const [mode, setMode] = useState<'shared' | 'allocated'>(
    languages.length && current.languageShares ? 'allocated' : 'shared',
  );
  const [allocationEdited, setAllocationEdited] = useState(false);
  const [shares, setShares] = useState<Partial<Record<LanguageCode, string>>>(() =>
    Object.fromEntries(
      Object.entries(current.languageShares ?? {})
        .filter(([code]) => languages.includes(code as LanguageCode))
        .map(([language, share]) => [language, String(share)]),
    ),
  );
  const total = Object.values(
    allocationEdited ? shares : (current.languageShares ?? {}),
  ).reduce<number>((sum, share) => sum + Number(share), 0);
  const invalidShare = (value: number) => !Number.isInteger(value) || value < 0 || value > 100;
  const hasInvalidShare = Object.values(shares).some((value) => invalidShare(Number(value)));
  const plan = learningPlanSchema.safeParse({
    minutesByWeekday: minutes.map((value) => (value === '' ? Number.NaN : Number(value))),
    allowCarryOver: carry,
    languageShares: !allocationEdited
      ? current.languageShares
      : mode === 'shared'
        ? null
        : Object.fromEntries(
            Object.entries(shares)
              .filter(([, share]) => Number(share) !== 0)
              .map(([language, share]) => [language, Number(share)]),
          ),
  });
  const currentShares = current.languageShares ?? {};
  const changed =
    carry !== current.allowCarryOver ||
    minutes.some((value, day) => value === '' || Number(value) !== current.minutesByWeekday[day]) ||
    (allocationEdited &&
      ((mode === 'allocated') !== !!current.languageShares ||
        (mode === 'allocated' &&
          LANGUAGE_CODES.some(
            (language) => Number(shares[language] ?? 0) !== (currentShares[language] ?? 0),
          ))));
  const saving = useMutation({
    mutationFn: async (learningPlan: LearningPlan) => {
      if (!hasServerAuthority() || client.getQueryData<Me>(ACCOUNT_KEY)?.id !== accountId)
        return false;
      await request('/account', { method: 'PATCH', body: { learningPlan } });
      await client.invalidateQueries({ queryKey: ACCOUNT_KEY });
      if (client.getQueryData<Me>(ACCOUNT_KEY)?.id !== accountId) return false;
      void client.invalidateQueries({ queryKey: ['study-plan'] });
      void client.invalidateQueries({ queryKey: ['study-progress', accountId] });
      return true;
    },
    onSuccess: (saved) => {
      if (saved) toast.show(t('plan.saved'));
    },
  });

  const navigation = useBlocker({
    withResolver: true,
    shouldBlockFn: () => changed && !saving.isPending,
    enableBeforeUnload: changed,
  });
  const editable = server && !saving.isPending;
  const setDayMinutes = (value: string) =>
    setMinutes((previous) => previous.map((old, index) => (index === day ? value : old)));
  const allocation = (share: number) =>
    validMinutes
      ? t('plan.minuteValue', { minutes: numeric.format((Number(selectedMinutes) * share) / 100) })
      : '–';
  const selectedLabel = t(`plan.weekday.${day}`);
  const usesSharedTime =
    hasUnspecifiedDecks || languages.some((language) => !Number(shares[language]));
  const remainderLabel = usesSharedTime ? 'plan.unassigned' : 'plan.noSharedDecks';

  return (
    <form
      className="flex flex-col gap-24"
      onSubmit={(event) => {
        event.preventDefault();
        if (plan.success && server && changed && !saving.isPending) saving.mutate(plan.data);
      }}
    >
      <PageHeader
        title={t('plan.title')}
        back={back}
        actions={
          <Button
            type="submit"
            className="w-72"
            variant="primary"
            disabled={!editable || !plan.success || !changed}
            busy={saving.isPending}
          >
            {t('common.save')}
          </Button>
        }
      />
      <fieldset className="min-w-0" aria-labelledby="plan-week">
        <div className="mb-12 flex flex-wrap items-baseline justify-between gap-8">
          <h2 id="plan-week" className="text-20 font-semibold text-primary">
            {t('plan.week')}
          </h2>
          {invalidDay === undefined && (
            <span className="text-14 tabular-nums text-secondary">
              {t('plan.weekTotal', { minutes: numeric.format(weeklyTotal) })}
            </span>
          )}
        </div>
        <Card>
          <div className="relative -mx-8 grid grid-cols-7">
            <DayHighlight index={weekdays.indexOf(day)} />
            {weekdays.map((index, position) => (
              <button
                type="button"
                key={index}
                aria-label={
                  validDays[index]
                    ? t('plan.dayAllocation', {
                        day: t(`plan.weekday.${index}`),
                        minutes: Number(minutes[index]),
                      })
                    : t('plan.invalidTime', { day: t(`plan.weekday.${index}`) })
                }
                aria-pressed={day === index}
                onClick={() => setDay(index)}
                className="relative flex min-h-56 min-w-0 flex-col items-center justify-center gap-4 rounded-12 text-13 text-secondary hover:text-primary aria-pressed:text-accent focus-visible:outline-offset-[-2px]"
              >
                <span>{dayLabels.format(Date.UTC(2024, 0, 1 + position))}</span>
                <span
                  className={`font-semibold tabular-nums ${!validDays[index] ? 'text-error' : ''} ${Number(minutes[index]) >= 1000 ? 'text-13' : 'text-17'}`}
                  aria-hidden="true"
                >
                  {validDays[index] ? Number(minutes[index]) : '–'}
                </span>
              </button>
            ))}
          </div>
          <div className="mt-16 flex flex-wrap items-center justify-between gap-8 border-t border-subtle pt-16 max-[369px]:flex-col">
            <label htmlFor={minutesId} className="text-15 font-semibold text-primary">
              {selectedLabel}
            </label>
            <div className="flex items-center gap-4 [&>button]:w-44 [&>button]:px-0 [&_input]:w-[5.5rem]">
              <Button
                aria-label={t('plan.lessTime')}
                disabled={!editable || !validMinutes || Number(selectedMinutes) === 0}
                onClick={() => setDayMinutes(String(Math.max(0, Number(selectedMinutes) - 5)))}
              >
                <Minus size={18} aria-hidden="true" />
              </Button>
              <span className="relative">
                <Input
                  id={minutesId}
                  className="pr-40 pl-8 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                  type="number"
                  min={0}
                  max={1440}
                  required
                  inputMode="numeric"
                  value={selectedMinutes}
                  disabled={!editable}
                  invalid={!validMinutes}
                  aria-describedby={validMinutes ? `${minutesId}-unit` : `${minutesId}-error`}
                  onChange={(event) => setDayMinutes(event.currentTarget.value)}
                />
                <span
                  id={`${minutesId}-unit`}
                  className="pointer-events-none absolute inset-y-0 right-8 flex items-center text-14 text-secondary"
                >
                  {t('plan.minutesUnit')}
                </span>
              </span>
              <Button
                aria-label={t('plan.moreTime')}
                disabled={!editable || !validMinutes || Number(selectedMinutes) === 1440}
                onClick={() => setDayMinutes(String(Math.min(1440, Number(selectedMinutes) + 5)))}
              >
                <Plus size={18} aria-hidden="true" />
              </Button>
            </div>
          </div>
          {invalidDay !== undefined && (
            <p role="status" id={`${minutesId}-error`} className="mt-8 text-14 text-error">
              {t('plan.invalidTime', {
                day: validMinutes ? t(`plan.weekday.${invalidDay}`) : selectedLabel,
              })}
            </p>
          )}
          <div className="flex min-h-44 items-center justify-end">
            {dayGroup.some((index) => minutes[index] !== selectedMinutes) ? (
              <Button
                variant="text"
                disabled={!editable || !validMinutes}
                onClick={() =>
                  setMinutes((previous) =>
                    previous.map((value, index) =>
                      dayGroup.includes(index) ? selectedMinutes : value,
                    ),
                  )
                }
              >
                {t(day > 0 && day < 6 ? 'plan.applyWeekdays' : 'plan.applyWeekend')}
              </Button>
            ) : (
              <span className="text-14 text-secondary">
                {t(day > 0 && day < 6 ? 'plan.sameWeekdays' : 'plan.sameWeekend')}
              </span>
            )}
          </div>
          <div className="mt-4 flex items-center justify-between gap-12 border-t border-subtle pt-16">
            <div className="flex min-w-0 flex-col gap-4">
              <label htmlFor={carryId} className="text-15 font-medium text-primary">
                {t('plan.carry')}
              </label>
              <span id={carryHintId} className="text-14 text-secondary">
                {t('plan.carryHint')}
              </span>
            </div>
            <Switch
              id={carryId}
              label={t('plan.carry')}
              describedBy={carryHintId}
              checked={carry}
              disabled={!editable}
              onChange={setCarry}
            />
          </div>
        </Card>
      </fieldset>
      {languages.length > 0 && (
        <section className="flex min-w-0 flex-col gap-12" aria-labelledby="plan-languages">
          <div className="flex flex-wrap items-baseline justify-between gap-8">
            <h2 id="plan-languages" className="text-20 font-semibold text-primary">
              {t('plan.mode')}
            </h2>
            <span className="text-14 text-secondary">{selectedLabel}</span>
          </div>
          <Card className="flex flex-col gap-12">
            <Segmented
              label={t('plan.mode')}
              value={mode}
              disabled={!editable}
              onChange={(value) => {
                setMode(value);
                setAllocationEdited(true);
              }}
              options={[
                { value: 'shared', label: t('plan.shared') },
                { value: 'allocated', label: t('plan.allocated') },
              ]}
            />
            <div key={mode} className="neu-fade-in divide-y divide-subtle">
              {mode === 'allocated' ? (
                languages.map((language) => {
                  const name = t(`lang.${language}`);
                  const share = Number(shares[language] || 0);
                  const minutesForLanguage = invalidShare(share)
                    ? '–'
                    : share || total >= 100
                      ? allocation(share)
                      : t('plan.shared');
                  const setShare = (value: string) => {
                    setAllocationEdited(true);
                    setShares((previous) => ({ ...previous, [language]: value }));
                  };
                  return (
                    <div
                      key={language}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-16 py-8"
                    >
                      <div className="col-span-2 flex items-baseline justify-between gap-8 text-15">
                        <span className="font-semibold text-primary">{name}</span>
                        <span className="shrink-0 tabular-nums text-secondary">
                          {minutesForLanguage}
                        </span>
                      </div>
                      <Range
                        data-plan-share=""
                        aria-label={t('plan.adjustShare', { language: name })}
                        aria-valuetext={t('plan.shareValue', { share, time: minutesForLanguage })}
                        min={0}
                        max={100}
                        value={Math.max(0, Math.min(100, share))}
                        className="min-h-44 disabled:cursor-not-allowed disabled:opacity-40"
                        disabled={!editable}
                        onValueChange={(value) => setShare(String(value))}
                      />
                      <span className="relative">
                        <Input
                          type="number"
                          min={0}
                          max={100}
                          inputMode="numeric"
                          placeholder="0"
                          invalid={invalidShare(share)}
                          aria-label={t('plan.shareLabel', { language: name })}
                          className="w-72 py-8 pr-24 pl-8 text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                          disabled={!editable}
                          value={shares[language] ?? ''}
                          onChange={(event) => setShare(event.currentTarget.value)}
                        />
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 right-8 flex items-center text-14 text-secondary"
                        >
                          %
                        </span>
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-8 pt-4 text-15">
                  <span className="text-secondary">
                    {languages.map((code) => t(`lang.${code}`)).join(' · ')}
                  </span>
                  <strong className="font-semibold text-primary">{allocation(100)}</strong>
                </div>
              )}
              {mode === 'allocated' && (
                <div
                  role="status"
                  className="flex min-h-56 items-center justify-between gap-8 pt-8 text-14"
                >
                  {hasInvalidShare ? (
                    <span className="text-error">{t('plan.invalidShare')}</span>
                  ) : total > 100 || total === 0 || total === 100 ? (
                    <span className={total > 100 ? 'text-error' : 'text-secondary'}>
                      {t(
                        total === 100
                          ? 'plan.allAssigned'
                          : total > 100
                            ? 'plan.tooMuch'
                            : 'plan.addShare',
                      )}
                    </span>
                  ) : (
                    <>
                      <span className="text-secondary">
                        {t(remainderLabel, { share: 100 - total })}
                      </span>
                      <strong className="shrink-0 font-semibold tabular-nums text-primary">
                        {allocation(100 - total)}
                      </strong>
                    </>
                  )}
                </div>
              )}
            </div>
          </Card>
        </section>
      )}
      {!server && (
        <p role="status" className="text-15 text-secondary">
          {t('plan.online')}
        </p>
      )}
      {saving.error && (
        <p role="alert" className="text-15 text-error">
          {t(describe(saving.error).key, describe(saving.error).values)}
        </p>
      )}
      <Dialog
        open={navigation.status === 'blocked'}
        onOpenChange={() => navigation.reset?.()}
        title={t('note.leaveTitle')}
        description={t('note.leaveBody')}
      >
        <DialogFooter>
          <Button variant="destructive" full onClick={() => navigation.proceed?.()}>
            {t('note.discardChanges')}
          </Button>
          <Button variant="text" full onClick={() => navigation.reset?.()}>
            {t('note.keepEditing')}
          </Button>
        </DialogFooter>
      </Dialog>
    </form>
  );
}
