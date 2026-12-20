import type { ReactNode } from "react";
import { Link } from "react-router";

interface PortalHeaderProps {
  rightSlot?: ReactNode;
  subtitle?: string | null;
}

export function PortalHeader({
  rightSlot,
  subtitle = "Est. 2009 · Davao",
}: PortalHeaderProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-navy-900/10 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <img
            src="/logos/mnrc_logo.png"
            alt="Mind's Nest Review Center Davao"
            className="h-10 w-10 shrink-0 object-contain sm:h-11 sm:w-11"
          />
          <div className="min-w-0">
            <p className="truncate font-display text-[15px] font-semibold tracking-tight text-navy-900 sm:text-lg">
              Mind&apos;s Nest Review Center
            </p>
            {subtitle && (
              <p className="truncate font-display text-xs italic text-navy-500">
                {subtitle}
              </p>
            )}
          </div>
        </Link>

        {rightSlot && <div className="flex shrink-0 items-center gap-2 sm:gap-3">{rightSlot}</div>}
      </div>
    </header>
  );
}
