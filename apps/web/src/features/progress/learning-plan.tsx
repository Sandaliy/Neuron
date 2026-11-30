import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useId, useState } from 'react';

import { LANGUAGE_CODES, learningPlanOf, learningPlanSchema } from '@neuron/shared';
import type { LanguageCode, LearningPlan, Me } from '@neuron/shared';

import { useTranslate } from '../../i18n/locale';
import { ACCOUNT_KEY, useAccount } from '../../lib/account';
import { describe, request } from '../../lib/api';
import { hasServerAuthority, useCapabilities } from '../../lib/capabilities';
import { Button } from '../../ui/button';
import { Card } from '../../ui/card';
import { Input } from '../../ui/input';
import { BackLink, PageHeader } from '../../ui/page-header';
import { Segmented } from '../../ui/segmented';
import { ErrorState, SkeletonRows } from '../../ui/states';
import { Switch } from '../../ui/switch';
import { useToast } from '../../ui/toast';

const weekdays = [0, 1, 2, 3, 4, 5, 6] as const;

export function LearningPlanScreen() {
  const t = useTranslate();
  const navigate = useNavigate();
  const account = useAccount();
  const current =
    account.data && learningPlanOf(account.data.settings, account.data.languageShares);
  return (
    <section data-screen="" className="flex flex-col gap-24">
      <PageHeader
        title={t('plan.title')}
        back={
          <BackLink
            label={t('settings.title')}
            onClick={() => void navigate({ to: '/settings' })}
          />
        }
      />
      {current && account.data ? (
        <PlanForm
          key={`${account.data.id}:${JSON.stringify(current)}`}
          current={current}
          accountId={account.data.id}
        />
      ) : account.isError ? (
        <ErrorState
          message={t(describe(account.error).key)}
          retryLabel={t('common.retry')}
          onRetry={() => void account.refetch()}
        />
      ) : (
        <SkeletonRows />
      )}
    </section>
  );
}

function PlanForm({ current, accountId }: { current: LearningPlan; accountId: string }) {
  const t = useTranslate();
  const client = useQueryClient();
  const toast = useToast();
  const { server } = useCapabilities();
  const carryId = useId();
  const [minutes, setMinutes] = useState(() => current.minutesByWeekday.map(String));
  const [carry, setCarry] = useState(current.allowCarryOver);
  const [mode, setMode] = useState<'shared' | 'allocated'>(
    current.languageShares ? 'allocated' : 'shared',
  );
  const [shares, setShares] = useState<Partial<Record<LanguageCode, string>>>(() =>
    Object.fromEntries(
      Object.entries(current.languageShares ?? {}).map(([language, share]) => [
        language,
        String(share),
      ]),
    ),
  );
  const total = Object.values(shares).reduce((sum, share) => sum + Number(share), 0);
  const plan = learningPlanSchema.safeParse({
    minutesByWeekday: minutes.map((value) => (value === '' ? Number.NaN : Number(value))),
    allowCarryOver: carry,
    languageShares:
      mode === 'shared'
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
    minutes.some((value, day) => Number(value) !== current.minutesByWeekday[day]) ||
    (mode === 'allocated') !== !!current.languageShares ||
    (mode === 'allocated' &&
      LANGUAGE_CODES.some(
        (language) => Number(shares[language] ?? 0) !== (currentShares[language] ?? 0),
      ));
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

  return (
    <form
      className="flex flex-col gap-24"
      onSubmit={(event) => {
        event.preventDefault();
        if (plan.success && server && changed && !saving.isPending) saving.mutate(plan.data);
      }}
    >
      <Card className="flex flex-col gap-16">
        <fieldset className="min-w-0">
          <legend className="mb-12 text-17 text-primary">{t('plan.week')}</legend>
          <div className="grid grid-cols-2 gap-12 sm:grid-cols-4">
            {weekdays.map((day) => (
              <label key={day} className="flex min-w-0 flex-col gap-4 text-13 text-secondary">
                {t(`plan.weekday.${day}`)}
                <Input
                  type="number"
                  min={0}
                  max={1440}
                  inputMode="numeric"
                  required
                  value={minutes[day]}
                  disabled={!server || saving.isPending}
                  onChange={(event) => {
                    const value = event.currentTarget.value;
                    setMinutes((previous) => previous.map((old, at) => (at === day ? value : old)));
                  }}
                />
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex min-h-44 items-center justify-between gap-12">
          <label htmlFor={carryId} className="text-14 text-secondary">
            {t('plan.carry')}
          </label>
          <Switch
            id={carryId}
            label={t('plan.carry')}
            checked={carry}
            disabled={!server || saving.isPending}
            onChange={setCarry}
          />
        </div>
      </Card>
      <Card className="flex flex-col gap-12">
        <h2 className="text-17 text-primary">{t('plan.mode')}</h2>
        <Segmented
          label={t('plan.mode')}
          value={mode}
          onChange={setMode}
          disabled={!server || saving.isPending}
          options={[
            { value: 'shared', label: t('plan.shared') },
            { value: 'allocated', label: t('plan.allocated') },
          ]}
        />
        {mode === 'allocated' ? (
          <>
            <p className="text-14 text-secondary">{t('plan.allocationHelp')}</p>
            <div className="grid min-w-0 grid-cols-2 gap-12 sm:grid-cols-3">
              {LANGUAGE_CODES.map((language) => (
                <label
                  key={language}
                  className="flex min-w-0 flex-col gap-4 text-13 text-secondary"
                >
                  {t('plan.shareLabel', { language: t(`lang.${language}`) })}
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    inputMode="numeric"
                    placeholder="0"
                    disabled={!server || saving.isPending}
                    value={shares[language] ?? ''}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setShares((previous) => ({ ...previous, [language]: value }));
                    }}
                  />
                </label>
              ))}
            </div>
            <p
              role="status"
              className={total > 100 ? 'text-14 text-error' : 'text-14 text-secondary'}
            >
              {total > 100
                ? t('plan.tooMuch')
                : total === 0
                  ? t('plan.addShare')
                  : t('plan.unassigned', { share: 100 - total })}
            </p>
          </>
        ) : (
          <p className="text-14 text-secondary">{t('plan.sharedHelp')}</p>
        )}
      </Card>
      {!server ? (
        <p role="status" className="text-14 text-secondary">
          {t('plan.online')}
        </p>
      ) : null}
      {saving.error ? (
        <p role="alert" className="text-14 text-error">
          {t(describe(saving.error).key, describe(saving.error).values)}
        </p>
      ) : null}
      <Button
        type="submit"
        variant="primary"
        full
        disabled={!server || !plan.success || !changed}
        busy={saving.isPending}
      >
        {t('common.save')}
      </Button>
    </form>
  );
}
