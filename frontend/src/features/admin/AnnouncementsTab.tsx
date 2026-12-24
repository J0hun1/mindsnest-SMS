import { useState } from "react";
import { Pin, Plus, Trash2 } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import {
  useAdminAnnouncements,
  useAdminBatches,
  useCreateAnnouncement,
  useDeleteAnnouncement,
  useUpdateAnnouncement,
} from "@/features/admin/hooks";
import type { ProgramCode } from "@/features/batches/types";
import { ApiError } from "@/lib/api";

const INPUT_CLASS =
  "mt-1 h-11 w-full rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm";

function formatShortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}

export function AnnouncementsTab() {
  const announcementsQuery = useAdminAnnouncements();
  const batchesQuery = useAdminBatches();
  const createAnnouncement = useCreateAnnouncement();
  const updateAnnouncement = useUpdateAnnouncement();
  const deleteAnnouncement = useDeleteAnnouncement();

  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<"schedule" | "announcement" | "reminder">(
    "announcement",
  );
  const [program, setProgram] = useState<"" | ProgramCode>("");
  const [batchId, setBatchId] = useState("");
  const [isPinned, setIsPinned] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await createAnnouncement.mutateAsync({
        title: title.trim(),
        body: body.trim(),
        category,
        program: program || null,
        batch_id: batchId || null,
        is_pinned: isPinned,
      });
      setTitle("");
      setBody("");
      setProgram("");
      setBatchId("");
      setIsPinned(false);
      setShowForm(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to publish announcement.");
    }
  };

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-900/10 pb-5">
        <div>
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            Review Schedules &amp; Announcements
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Post center-wide, program-specific, or batch-specific notices directly to student
            dashboards.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-3.5 w-3.5 text-gold-400" />
          New Notice
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-crimson-100 px-4 py-3 text-xs font-medium text-crimson-600">
          {error}
        </p>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="ann-category" className="block text-xs font-semibold text-navy-900">
                Category
              </label>
              <select
                id="ann-category"
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as "schedule" | "announcement" | "reminder")
                }
                className={INPUT_CLASS}
              >
                <option value="announcement">Announcement</option>
                <option value="schedule">Schedule</option>
                <option value="reminder">Reminder</option>
              </select>
            </div>
            <div>
              <label htmlFor="ann-program" className="block text-xs font-semibold text-navy-900">
                Target Program
              </label>
              <select
                id="ann-program"
                value={program}
                onChange={(e) => {
                  setProgram(e.target.value as "" | ProgramCode);
                  setBatchId("");
                }}
                className={INPUT_CLASS}
              >
                <option value="">All Students (Global)</option>
                <option value="PNLE">Nursing (PNLE)</option>
                <option value="RTLE">Respiratory Therapy (RTLE)</option>
              </select>
            </div>
            <div>
              <label htmlFor="ann-batch" className="block text-xs font-semibold text-navy-900">
                Specific Batch (Optional)
              </label>
              <select
                id="ann-batch"
                value={batchId}
                onChange={(e) => setBatchId(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Any Batch</option>
                {batchesQuery.data?.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="ann-title" className="block text-xs font-semibold text-navy-900">
                Title
              </label>
              <input
                id="ann-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Orientation & Pink Form Schedule"
                className={INPUT_CLASS}
                required
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="ann-body" className="block text-xs font-semibold text-navy-900">
                Message Body
              </label>
              <textarea
                id="ann-body"
                rows={3}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Write the full schedule or announcement details for reviewees."
                className="mt-1 w-full rounded-xl border border-mist-200 bg-white px-3 py-2.5 text-base text-navy-900 focus:border-gold-500 sm:text-sm"
                required
              />
            </div>
          </div>

          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="h-4 w-4 accent-navy-900"
            />
            Pin notice to top of student dashboard
          </label>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-white/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createAnnouncement.isPending}
              className="min-h-11 cursor-pointer rounded-full bg-navy-900 px-5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {createAnnouncement.isPending ? "Publishing…" : "Publish Notice"}
            </button>
          </div>
        </form>
      )}

      {announcementsQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-20 w-full rounded-2xl" />
          <Skeleton className="h-20 w-full rounded-2xl" />
        </div>
      ) : (announcementsQuery.data?.length ?? 0) === 0 ? (
        <p className="mt-6 rounded-2xl bg-mist-50 px-5 py-8 text-center text-sm text-navy-500">
          No announcements published yet.
        </p>
      ) : (
        <div className="mt-5 divide-y divide-navy-900/10">
          {announcementsQuery.data?.map((item) => (
            <article key={item.id} className="flex flex-col justify-between gap-3 py-4 sm:flex-row">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold capitalize text-gold-600">{item.category}</span>
                  <span className="text-navy-500">·</span>
                  <span className="text-navy-500">
                    {item.batch_code ?? item.program ?? "All Students"}
                  </span>
                  <span className="text-navy-500">·</span>
                  <span className="tnum text-navy-500">{formatShortDate(item.published_at)}</span>
                </div>
                <h3 className="mt-1 font-display text-base font-semibold text-navy-900">
                  {item.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-navy-500">{item.body}</p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {confirmDeleteId === item.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-mist-50 px-4 text-xs font-semibold text-navy-500 hover:bg-mist-100"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={deleteAnnouncement.isPending}
                      onClick={() => {
                        void deleteAnnouncement
                          .mutateAsync(item.id)
                          .finally(() => setConfirmDeleteId(null));
                      }}
                      className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-crimson-600 px-4 text-xs font-semibold text-white disabled:opacity-60"
                    >
                      Confirm Delete
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void updateAnnouncement.mutateAsync({
                          announcementId: item.id,
                          payload: { is_pinned: !item.is_pinned },
                        })
                      }
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-mist-50 px-3.5 text-xs font-semibold text-navy-900 hover:bg-mist-100"
                    >
                      <Pin
                        className={item.is_pinned ? "h-3.5 w-3.5 text-gold-600" : "h-3.5 w-3.5"}
                      />
                      {item.is_pinned ? "Pinned" : "Pin"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-mist-50 text-crimson-600 hover:bg-crimson-100"
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
