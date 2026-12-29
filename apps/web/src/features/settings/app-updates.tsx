import { useMutation } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';

import { useTranslate } from '../../i18n/locale';
import { useOffline } from '../../lib/offline';
import { useShellCache } from '../../lib/pwa';
import { Spinner } from '../../ui/spinner';

export function AppUpdates() {
  const t = useTranslate();
  const { validated, offline } = useOffline();
  const { waiting } = useShellCache();
  const updates = useMutation({
    mutationFn: async () => {
      const registration = await navigator.serviceWorker.getRegistration();
      if (!registration) throw new Error('worker_unavailable');
      await registration.update();
      const installing = registration.installing;
      if (!installing) return;
      await new Promise<void>((resolve, reject) => {
        const changed = () => {
          if (!['installed', 'activated', 'redundant'].includes(installing.state)) return;
          installing.removeEventListener('statechange', changed);
          if (installing.state === 'redundant') reject(new Error('update_failed'));
          else resolve();
        };
        installing.addEventListener('statechange', changed);
        changed();
      });
    },
  });

  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return null;
  const status = waiting
    ? t('offline.update')
    : updates.isError
      ? t('offline.updateFailed')
      : updates.isSuccess
        ? t('offline.upToDate')
        : null;

  return (
    <section aria-label={t('settings.updates')} className="border-t border-subtle">
      <button
        type="button"
        data-tone="text"
        className="flex min-h-52 w-full items-center justify-between gap-12 rounded-8 text-left text-15 text-primary enabled:hover:text-accent disabled:cursor-not-allowed disabled:text-disabled"
        aria-busy={updates.isPending}
        disabled={!validated || offline || waiting || updates.isPending}
        onClick={() => updates.mutate()}
      >
        {t('offline.checkUpdate')}
        <span
          className="flex size-16 shrink-0 items-center justify-center text-secondary"
          aria-hidden="true"
        >
          {updates.isPending ? <Spinner /> : <RefreshCw size={16} strokeWidth={1.5} />}
        </span>
      </button>
      <p role="status" className="text-13 text-secondary not-empty:pb-8">
        {status}
      </p>
    </section>
  );
}
