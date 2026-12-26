import { useState } from "react";
import { Calendar, Pencil, Plus } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useAdminBatches, useCreateBatch, useUpdateBatch } from "@/features/admin/hooks";
import type { AdminBatch } from "@/features/admin/types";
import type { ProgramCode } from "@/features/batches/types";
import { ApiError } from "@/lib/api";
import { formatLongDate } from "@/lib/dates";
import { formatCentavosToPHP } from "@/lib/money";

const INPUT_CLASS =
  "mt-1 h-11 w-full rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm";

interface BatchesTabProps {
  isAdmin: boolean;
}

export function BatchesTab({ isAdmin }: BatchesTabProps) {
  const batchesQuery = useAdminBatches();
  const createBatch = useCreateBatch();
  const updateBatch = useUpdateBatch();

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<AdminBatch | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Create form fields
  const [code, setCode] = useState("");
  const [program, setProgram] = useState<ProgramCode>("PNLE");
  const [name, setName] = useState("");
  const [capacity, setCapacity] = useState("200");
  const [tuitionPhp, setTuitionPhp] = useState("25500");
  const [regFeePhp, setRegFeePhp] = useState("5000");
  const [startDate, setStartDate] = useState("2026-10-01");
  const [endDate, setEndDate] = useState("2027-05-14");
  const [scheduleSummary, setScheduleSummary] = useState("");

  // Edit form fields
  const [editName, setEditName] = useState("");
  const [editCapacity, setEditCapacity] = useState("");
  const [editTuitionPhp, setEditTuitionPhp] = useState("");
  const [editRegFeePhp, setEditRegFeePhp] = useState("");
  const [editSchedule, setEditSchedule] = useState("");
  const [editOpen, setEditOpen] = useState(true);

  const startEdit = (batch: AdminBatch) => {
    setError(null);
    setEditing(batch);
    setEditName(batch.name);
    setEditCapacity(String(batch.capacity));
    setEditTuitionPhp(String(batch.tuition_centavos / 100));
    setEditRegFeePhp(String(batch.min_downpayment_centavos / 100));
    setEditSchedule(batch.schedule_summary ?? "");
    setEditOpen(batch.is_open_for_registration);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const tuitionCentavos = Math.round(Number(tuitionPhp) * 100);
    const regFeeCentavos = Math.round(Number(regFeePhp) * 100);
    try {
      await createBatch.mutateAsync({
        code: code.trim().toUpperCase(),
        program,
        name: name.trim(),
        capacity: Number(capacity),
        tuition_centavos: tuitionCentavos,
        min_downpayment_centavos: regFeeCentavos,
        cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.2),
        magna_cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.3),
        summa_cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.5),
        start_date: startDate,
        end_date: endDate,
        access_expires_at: new Date(`${endDate}T23:59:59+08:00`).toISOString(),
        schedule_summary: scheduleSummary.trim() || null,
        is_open_for_registration: true,
      });
      setShowCreate(false);
      setCode("");
      setName("");
      setScheduleSummary("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to create batch.");
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    const tuitionCentavos = Math.round(Number(editTuitionPhp) * 100);
    const regFeeCentavos = Math.round(Number(editRegFeePhp) * 100);
    try {
      await updateBatch.mutateAsync({
        batchId: editing.id,
        payload: {
          name: editName.trim(),
          capacity: Number(editCapacity),
          tuition_centavos: tuitionCentavos,
          min_downpayment_centavos: regFeeCentavos,
          cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.2),
          magna_cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.3),
          summa_cum_laude_discount_centavos: Math.round(tuitionCentavos * 0.5),
          schedule_summary: editSchedule.trim() || null,
          is_open_for_registration: editOpen,
        },
      });
      setEditing(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Failed to update batch.");
    }
  };

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-900/10 pb-5">
        <div>
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            Face-to-Face Review Batches
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Manage Davao F2F seat caps, tuition rates, and open registration status.
          </p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setShowCreate((prev) => !prev);
              setEditing(null);
              setError(null);
            }}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
          >
            <Plus className="h-3.5 w-3.5 text-gold-400" />
            New Batch
          </button>
        )}
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-crimson-100 px-4 py-3 text-xs font-medium text-crimson-600">
          {error}
        </p>
      )}

      {isAdmin && showCreate && (
        <form
          onSubmit={handleCreate}
          className="mt-5 space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5"
        >
          <h3 className="font-display text-base font-semibold text-navy-900">
            Create New F2F Batch
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="batch-create-code" className="block text-xs font-semibold text-navy-900">
                Batch Code
              </label>
              <input
                id="batch-create-code"
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="PNLE-2027-NOV-B1"
                className={INPUT_CLASS}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-create-program"
                className="block text-xs font-semibold text-navy-900"
              >
                Program
              </label>
              <select
                id="batch-create-program"
                value={program}
                onChange={(e) => setProgram(e.target.value as ProgramCode)}
                className={INPUT_CLASS}
              >
                <option value="PNLE">Nursing (PNLE)</option>
                <option value="RTLE">Respiratory Therapy (RTLE)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="batch-create-capacity"
                className="block text-xs font-semibold text-navy-900"
              >
                Seat Capacity
              </label>
              <input
                id="batch-create-capacity"
                type="number"
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                min={1}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="batch-create-name" className="block text-xs font-semibold text-navy-900">
                Display Name
              </label>
              <input
                id="batch-create-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Nursing Review Program"
                className={INPUT_CLASS}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-create-schedule"
                className="block text-xs font-semibold text-navy-900"
              >
                Exam / Schedule
              </label>
              <input
                id="batch-create-schedule"
                type="text"
                value={scheduleSummary}
                onChange={(e) => setScheduleSummary(e.target.value)}
                placeholder="NLE Exam: Nov 2027"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label
                htmlFor="batch-create-tuition"
                className="block text-xs font-semibold text-navy-900"
              >
                Full Tuition (PHP)
              </label>
              <input
                id="batch-create-tuition"
                type="number"
                value={tuitionPhp}
                onChange={(e) => setTuitionPhp(e.target.value)}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-create-regfee"
                className="block text-xs font-semibold text-navy-900"
              >
                Downpayment (PHP)
              </label>
              <input
                id="batch-create-regfee"
                type="number"
                value={regFeePhp}
                onChange={(e) => setRegFeePhp(e.target.value)}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-2">
              <div>
                <label
                  htmlFor="batch-create-start"
                  className="block text-xs font-semibold text-navy-900"
                >
                  Start Date
                </label>
                <input
                  id="batch-create-start"
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className={`${INPUT_CLASS} tnum`}
                  required
                />
              </div>
              <div>
                <label
                  htmlFor="batch-create-end"
                  className="block text-xs font-semibold text-navy-900"
                >
                  End Date
                </label>
                <input
                  id="batch-create-end"
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className={`${INPUT_CLASS} tnum`}
                  required
                />
              </div>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-white/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createBatch.isPending}
              className="min-h-11 cursor-pointer rounded-full bg-navy-900 px-5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {createBatch.isPending ? "Creating…" : "Create Batch"}
            </button>
          </div>
        </form>
      )}

      {isAdmin && editing && (
        <form
          onSubmit={handleSaveEdit}
          className="mt-5 space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5"
        >
          <h3 className="font-display text-base font-semibold text-navy-900">
            Edit Batch: {editing.code}
          </h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor="batch-edit-name" className="block text-xs font-semibold text-navy-900">
                Display Name
              </label>
              <input
                id="batch-edit-name"
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className={INPUT_CLASS}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-edit-capacity"
                className="block text-xs font-semibold text-navy-900"
              >
                Seat Capacity
              </label>
              <input
                id="batch-edit-capacity"
                type="number"
                value={editCapacity}
                onChange={(e) => setEditCapacity(e.target.value)}
                min={1}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-edit-tuition"
                className="block text-xs font-semibold text-navy-900"
              >
                Tuition (PHP)
              </label>
              <input
                id="batch-edit-tuition"
                type="number"
                value={editTuitionPhp}
                onChange={(e) => setEditTuitionPhp(e.target.value)}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-edit-regfee"
                className="block text-xs font-semibold text-navy-900"
              >
                Downpayment (PHP)
              </label>
              <input
                id="batch-edit-regfee"
                type="number"
                value={editRegFeePhp}
                onChange={(e) => setEditRegFeePhp(e.target.value)}
                className={`${INPUT_CLASS} tnum`}
                required
              />
            </div>
            <div>
              <label
                htmlFor="batch-edit-schedule"
                className="block text-xs font-semibold text-navy-900"
              >
                Exam / Schedule
              </label>
              <input
                id="batch-edit-schedule"
                type="text"
                value={editSchedule}
                onChange={(e) => setEditSchedule(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-xs font-semibold text-navy-900">
            <input
              type="checkbox"
              checked={editOpen}
              onChange={(e) => setEditOpen(e.target.checked)}
              className="h-4 w-4 accent-navy-900"
            />
            Open for online pre-registration
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(null)}
              className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-white/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={updateBatch.isPending}
              className="min-h-11 cursor-pointer rounded-full bg-navy-900 px-5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {updateBatch.isPending ? "Saving…" : "Save Changes"}
            </button>
          </div>
        </form>
      )}

      {batchesQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
        </div>
      ) : (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {batchesQuery.data?.map((batch) => (
            <div key={batch.id} className="rounded-2xl bg-mist-50 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-semibold text-navy-900">
                    {batch.name}
                  </h3>
                  <p className="tnum text-xs text-navy-500">
                    {batch.code} · {batch.program}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge
                    tone={batch.is_open_for_registration ? "emerald" : "neutral"}
                    label={batch.is_open_for_registration ? "Open" : "Closed"}
                  />
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => startEdit(batch)}
                      className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white text-navy-900 hover:text-gold-600"
                      aria-label={`Edit ${batch.code}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <p className="mt-2.5 flex items-center gap-1.5 text-xs text-navy-500">
                <Calendar className="h-3.5 w-3.5 text-gold-500" />
                {formatLongDate(batch.start_date)} – {formatLongDate(batch.end_date)}
              </p>
              {batch.schedule_summary && (
                <p className="mt-1 text-xs font-medium text-navy-900">{batch.schedule_summary}</p>
              )}

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-navy-900/10 pt-3 text-xs">
                <span className="tnum text-navy-500">
                  Tuition{" "}
                  <strong className="text-navy-900">
                    {formatCentavosToPHP(batch.tuition_centavos)}
                  </strong>{" "}
                  · Downpayment{" "}
                  <strong className="text-gold-600">
                    {formatCentavosToPHP(batch.min_downpayment_centavos)}
                  </strong>
                </span>
                <span className="tnum font-semibold text-navy-900">
                  {batch.confirmed_count} / {batch.capacity} seats
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
