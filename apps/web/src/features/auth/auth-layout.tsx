import { useEffect, useRef } from 'react';

import type { ReactNode } from 'react';

/** Keep the phone form anchored while native focus scrolling reveals its fields. */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
  focusTitle = false,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly children: ReactNode;
  readonly footer?: ReactNode;
  readonly focusTitle?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusTitle) heading.current?.focus({ preventScroll: true });
  }, [focusTitle]);

  return (
    <div
      className={[
        'flex min-h-dvh w-full flex-col px-16',
        'pt-[calc(var(--safe-top)+32px)] sm:pt-[calc(var(--safe-top)+16px)]',
        'pb-[calc(var(--safe-bottom)+16px+var(--keyboard-inset))]',
      ].join(' ')}
    >
      <div
        data-form=""
        data-g="card"
        className={[
          'neu-screen-in mx-auto flex w-full max-w-[420px] flex-col gap-20 sm:pointer-fine:my-auto',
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
          {subtitle ? <p className="text-14 leading-body text-secondary">{subtitle}</p> : undefined}
        </header>

        <div className="flex flex-col gap-20">{children}</div>

        {footer ? <div className="flex flex-col gap-12 text-13">{footer}</div> : undefined}
      </div>
    </div>
  );
}
