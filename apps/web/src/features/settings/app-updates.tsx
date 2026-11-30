import { useMutation } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';

import { useTranslate } from '../../i18n/locale';
import { useOffline } from '../../lib/offline';
import { useShellCache } from '../../lib/pwa';
import { Button } from '../../ui/button';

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
    <section aria-label={t('settings.updates')} className="border-t border-subtle pt-4">
      <Button
        variant="text"
        contentAlign="spread"
        className="w-full rounded-8 text-left text-secondary"
        busy={updates.isPending}
        disabled={!validated || offline || waiting}
        onClick={() => updates.mutate()}
      >
        {t('offline.checkUpdate')}
        <RefreshCw size={16} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
      </Button>
      <p role="status" className="text-14 text-secondary not-empty:pb-4">
        {status}
      </p>
    </section>
  );
}
