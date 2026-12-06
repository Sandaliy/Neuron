import { useEffect, useRef } from 'react';

import { useTranslate } from '../../i18n/locale';

import type { ReactNode } from 'react';

/** Centre the signed-out content in the visible viewport. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  focusTitle = false,
}: {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly focusTitle?: boolean;
}) {
  const t = useTranslate();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) heading.current?.focus({ preventScroll: true });
  }, [focusTitle]);

  return (
    <main className="neu-auth" data-viewport-scroll="">
      <div aria-hidden="true" data-safe-area-cover="" />
      <div
        data-viewport-center=""
        className="neu-auth-frame mx-auto flex w-full max-w-[452px] flex-col gap-20 px-16"
      >
        <div className="flex items-center justify-center gap-12">
          <img
            src="/icon.svg"
            alt=""
            width={48}
            height={48}
            className="rounded-12 border border-subtle"
          />
          <span className="font-display text-24 font-semibold tracking-tight text-primary">
            {t('app.name')}
          </span>
        </div>
        <div
          data-form=""
          data-g="card"
          className={[
            'neu-auth-in flex w-full flex-col gap-20',
            'rounded-24 border p-20 sm:p-24',
          ].join(' ')}
        >
          <header className="flex flex-col gap-8">
            <h1
              ref={heading}
              tabIndex={focusTitle ? -1 : undefined}
              className="font-display text-24 tracking-tight text-primary focus:outline-none"
            >
              {title}
            </h1>
            {subtitle ? (
              <p className="text-14 leading-body text-secondary">{subtitle}</p>
            ) : undefined}
          </header>

          <div className="flex flex-col gap-20">{children}</div>

          {footer ? <div className="flex flex-col gap-12 text-13">{footer}</div> : undefined}
        </div>
      </div>
    </main>
  );
}
