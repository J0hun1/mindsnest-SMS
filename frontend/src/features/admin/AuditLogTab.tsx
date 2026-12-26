import { useEffect, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Search, X } from "lucide-react";

import { FilterDropdown, type FilterDropdownOption } from "@/components/ui/FilterDropdown";
import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAdminAuditLogs } from "@/features/admin/hooks";

const ENTITY_TYPE_OPTIONS: FilterDropdownOption[] = [
  { value: "", label: "All Entity Types" },
  { value: "payment", label: "Payments" },
  { value: "enrollment", label: "Enrollments" },
  { value: "batch", label: "Batches" },
  { value: "user", label: "Staff & Admin Users" },
  { value: "announcement", label: "Announcements" },
  { value: "export", label: "Roster Exports" },
];

function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(iso));
}

export function AuditLogTab() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [entityType, setEntityType] = useState("");
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch((prev) => {
        if (prev !== searchInput) {
          setPage(1);
        }
        return searchInput;
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const logsQuery = useAdminAuditLogs({
    search,
    entity_type: entityType,
    page,
    page_size: 25,
  });

  const items = logsQuery.data?.items ?? [];
  const meta = logsQuery.data?.meta;

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      <div className="border-b border-navy-900/10 pb-5">
        <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
          Audit Log Explorer
        </h2>
        <p className="mt-0.5 text-xs text-navy-500">
          Immutable anti-falsification ledger of every payment, honors decision, access change,
          batch update, staff account edit, and roster export.
        </p>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-navy-500" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search actor name, email, action, or note"
            className="h-11 w-full rounded-xl border border-navy-900/12 bg-white pl-10 pr-10 text-base text-navy-900 placeholder:text-navy-500/65 focus:border-gold-500 focus:outline-none sm:text-sm"
          />
          {searchInput && (
            <button
              type="button"
              aria-label="Clear audit search"
              onClick={() => {
                setSearchInput("");
                setSearch("");
                setPage(1);
              }}
              className="absolute right-2 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-navy-500 transition hover:bg-mist-50 hover:text-navy-900"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <FilterDropdown
          label="Filter by entity type"
          value={entityType}
          options={ENTITY_TYPE_OPTIONS}
          onChange={(next) => {
            setEntityType(next);
            setPage(1);
          }}
          align="right"
        />
      </div>

      {logsQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : items.length === 0 ? (
        <p className="mt-6 rounded-2xl bg-mist-50 px-5 py-8 text-center text-sm text-navy-500">
          No audit entries match your filters.
        </p>
      ) : (
        <div className="mt-5 divide-y divide-navy-900/10">
          {items.map((log) => {
            const isExpanded = expandedId === log.id;
            const tone = log.action.includes("voided") || log.action.includes("flagged")
              ? "crimson"
              : log.action.includes("verified") || log.action.includes("recorded")
                ? "emerald"
                : "navy";
            return (
              <div key={log.id} className="py-3.5">
                <button
                  type="button"
                  onClick={() => setExpandedId(isExpanded ? null : log.id)}
                  className="flex w-full cursor-pointer flex-col justify-between gap-2 text-left sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge tone={tone} label={log.action} withDot={false} />
                      <span className="text-xs font-semibold text-navy-900">
                        {log.actor_name ?? "System"}
                      </span>
                      {log.actor_role && (
                        <span className="text-xs text-navy-500">({log.actor_role})</span>
                      )}
                    </div>
                    {log.note && <p className="text-xs text-navy-500">{log.note}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-3 text-xs text-navy-500">
                    <span className="tnum">{formatDateTime(log.created_at)}</span>
                    {isExpanded ? (
                      <ChevronUp className="h-4 w-4 text-navy-900" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-navy-500" />
                    )}
                  </div>
                </button>

                {isExpanded && (
                  <div className="mt-3 min-w-0 space-y-3 rounded-2xl bg-mist-50 p-4 text-xs">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-navy-500">
                      <span className="min-w-0 break-all">
                        <strong className="text-navy-900">Entity:</strong> {log.entity_type}
                        {log.entity_id ? ` (${log.entity_id})` : ""}
                      </span>
                      {log.ip_address && (
                        <span className="tnum">
                          <strong className="text-navy-900">IP:</strong> {log.ip_address}
                        </span>
                      )}
                      {log.verified_by_name && (
                        <span>
                          <strong className="text-navy-900">Verified By:</strong>{" "}
                          {log.verified_by_name}
                        </span>
                      )}
                    </div>

                    <div className="grid min-w-0 gap-3 md:grid-cols-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-navy-900">Before State</p>
                        <pre className="mt-1.5 max-h-60 w-full overflow-auto rounded-xl bg-white p-3 font-mono text-[11px] leading-relaxed text-navy-500">
                          {log.before_state
                            ? JSON.stringify(log.before_state, null, 2)
                            : "— (New record)"}
                        </pre>
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-navy-900">After State</p>
                        <pre className="mt-1.5 max-h-60 w-full overflow-auto rounded-xl bg-white p-3 font-mono text-[11px] leading-relaxed text-navy-900">
                          {log.after_state
                            ? JSON.stringify(log.after_state, null, 2)
                            : "— (Deleted record)"}
                        </pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {meta && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-navy-900/10 pt-4 text-xs text-navy-500">
          <span className="tnum">
            Page {meta.page} of {meta.total_pages} · {meta.total_items} audit entries
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={meta.page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-navy-900/15 bg-white px-4 font-semibold text-navy-900 disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={meta.page >= meta.total_pages}
              onClick={() => setPage((p) => p + 1)}
              className="inline-flex min-h-11 cursor-pointer items-center gap-1 rounded-full border border-navy-900/15 bg-white px-4 font-semibold text-navy-900 disabled:opacity-45"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
