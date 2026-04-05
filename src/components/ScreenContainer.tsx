import type { PropsWithChildren, ReactNode } from 'react';

interface ScreenContainerProps extends PropsWithChildren {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export function ScreenContainer({
  title,
  subtitle,
  actions,
  children,
}: ScreenContainerProps) {
  return (
    <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-4 pb-8 pt-6">
      <header className="mb-6">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.24em] text-sky-300/80">
              Voice Score
            </p>
            <h1 className="text-3xl font-bold text-white">{title}</h1>
            {subtitle ? (
              <p className="mt-2 text-sm text-slate-300">{subtitle}</p>
            ) : null}
          </div>
          {actions ? <div>{actions}</div> : null}
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}