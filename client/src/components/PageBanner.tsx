import React from 'react';

interface PageBannerProps {
  titlePrefix: string;
  titleHighlight: string;
  subtitle: string;
  badge?: string;
  leftSlot?: React.ReactNode;
  actions?: React.ReactNode;
}

/**
 * Unified Single-Color Pemkab Sleman Institutional Page Header Banner.
 */
export const PageBanner: React.FC<PageBannerProps> = ({
  titlePrefix,
  titleHighlight,
  subtitle,
  badge,
  leftSlot,
  actions,
}) => {
  return (
    <div className="relative overflow-hidden bg-white rounded-xl border border-slate-200/90 border-l-[4.5px] border-l-[#0A3C75] px-6 py-4.5 shadow-[0_1px_8px_rgba(10,60,117,0.05)]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-14 -right-10 w-44 h-44 rounded-full bg-[#EEF4FB]/80"
      />

      <div className="relative flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          {leftSlot && <div className="shrink-0 mt-0.5">{leftSlot}</div>}
          <div className="min-w-0">
            {badge && (
              <div className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#0A3C75] bg-[#EEF4FB] border border-[#CBD8EA] px-2.5 py-0.5 rounded-md mb-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#0A3C75]" />
                {badge}
              </div>
            )}
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 leading-tight">
              {titlePrefix}{' '}
              <span className="text-[#0A3C75]">{titleHighlight}</span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-1 leading-relaxed max-w-2xl">
              {subtitle}
            </p>
          </div>
        </div>

        {actions && (
          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {actions}
          </div>
        )}
      </div>
    </div>
  );
};
