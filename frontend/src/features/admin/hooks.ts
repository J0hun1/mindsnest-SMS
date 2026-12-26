import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import type {
  AdminAnnouncement,
  AdminBatch,
  AdminEnrollmentDetail,
  AdminEnrollmentListResponse,
  AdminEnrollmentQueryParams,
  AdminStaffUser,
  AuditLogListResponse,
  DashboardKpis,
  ManualPaymentChannel,
} from "@/features/admin/types";
import type { ProgramCode } from "@/features/batches/types";
import { apiFetch, apiFetchBlob } from "@/lib/api";

function toQueryString(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      sp.set(k, String(v));
    }
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : "";
}

export function useAdminKpis(filters?: { program?: ProgramCode | ""; batch_id?: string }) {
  const qs = toQueryString({
    program: filters?.program,
    batch_id: filters?.batch_id,
  });
  return useQuery({
    queryKey: ["admin", "kpis", filters ?? {}],
    queryFn: () => apiFetch<DashboardKpis>(`/admin/dashboard/kpis${qs}`),
    staleTime: 15_000,
  });
}

export function useAdminEnrollments(params: AdminEnrollmentQueryParams) {
  const qs = toQueryString({
    search: params.search,
    program: params.program,
    batch_id: params.batch_id,
    payment_status: params.payment_status,
    application_status: params.application_status,
    latin_honors_status: params.latin_honors_status,
    sort_by: params.sort_by,
    sort_dir: params.sort_dir,
    page: params.page,
    page_size: params.page_size,
  });
  return useQuery({
    queryKey: ["admin", "enrollments", params],
    queryFn: () => apiFetch<AdminEnrollmentListResponse>(`/admin/enrollments${qs}`),
    staleTime: 10_000,
  });
}

export function useAdminEnrollmentDetail(enrollmentId: string | null) {
  return useQuery({
    queryKey: ["admin", "enrollment", enrollmentId],
    queryFn: () => apiFetch<AdminEnrollmentDetail>(`/admin/enrollments/${enrollmentId}`),
    enabled: Boolean(enrollmentId),
    staleTime: 10_000,
  });
}

function useInvalidateEnrollmentCaches() {
  const queryClient = useQueryClient();
  return (enrollmentId?: string) => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "kpis"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "enrollments"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    void queryClient.invalidateQueries({ queryKey: ["admin", "batches"] });
    void queryClient.invalidateQueries({ queryKey: ["batches"] });
    if (enrollmentId) {
      void queryClient.invalidateQueries({ queryKey: ["admin", "enrollment", enrollmentId] });
    }
  };
}

export function useRecordPayment(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: (payload: {
      payment_type: "downpayment" | "installment" | "full_payment";
      channel: ManualPaymentChannel;
      amount_centavos: number;
      reference_number: string;
      note?: string;
      override_capacity?: boolean;
    }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/enrollments/${enrollmentId}/payments`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useVerifyPayment(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: ({
      paymentId,
      verified_amount_centavos,
      note,
      override_capacity,
    }: {
      paymentId: string;
      verified_amount_centavos?: number;
      note?: string;
      override_capacity?: boolean;
    }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/payments/${paymentId}/verify`, {
        method: "POST",
        body: JSON.stringify({
          verified_amount_centavos,
          note,
          override_capacity: Boolean(override_capacity),
        }),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useFlagPayment(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: ({ paymentId, flag_reason }: { paymentId: string; flag_reason: string }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/payments/${paymentId}/flag`, {
        method: "POST",
        body: JSON.stringify({ flag_reason }),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useVoidPayment(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: ({ paymentId, void_reason }: { paymentId: string; void_reason: string }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/payments/${paymentId}/void`, {
        method: "POST",
        body: JSON.stringify({ void_reason }),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useDecideHonors(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: (payload: {
      decision: "confirmed" | "declined";
      discount_centavos?: number;
      note?: string;
    }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/enrollments/${enrollmentId}/latin-honors`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useUpdateDiscount(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: (payload: { discount_centavos: number; note: string }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/enrollments/${enrollmentId}/discount`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export function useUpdateAccess(enrollmentId: string) {
  const invalidate = useInvalidateEnrollmentCaches();
  return useMutation({
    mutationFn: (payload: {
      status: "active" | "suspended" | "revoked" | "completed";
      reason: string;
      access_expires_at?: string | null;
      override_capacity?: boolean;
    }) =>
      apiFetch<AdminEnrollmentDetail>(`/admin/enrollments/${enrollmentId}/access`, {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => invalidate(enrollmentId),
  });
}

export async function downloadRosterExport(
  format: "xlsx" | "csv",
  params: AdminEnrollmentQueryParams,
): Promise<void> {
  const qs = toQueryString({
    format,
    search: params.search,
    program: params.program,
    batch_id: params.batch_id,
    payment_status: params.payment_status,
    application_status: params.application_status,
    latin_honors_status: params.latin_honors_status,
  });
  const { blob, contentDisposition } = await apiFetchBlob(`/admin/exports/roster${qs}`);
  let filename = `mnrc-roster.${format}`;
  const match = contentDisposition?.match(/filename="?([^"]+)"?/i);
  if (match?.[1]) {
    filename = match[1];
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------------------------------------------------------------------------
// Batches, Users, Announcements & Audit Logs
// ---------------------------------------------------------------------------

export function useAdminBatches() {
  return useQuery({
    queryKey: ["admin", "batches"],
    queryFn: () => apiFetch<AdminBatch[]>("/admin/batches"),
    staleTime: 20_000,
  });
}

export function useCreateBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      code: string;
      program: ProgramCode;
      name: string;
      capacity: number;
      tuition_centavos: number;
      min_downpayment_centavos: number;
      cum_laude_discount_centavos: number;
      magna_cum_laude_discount_centavos: number;
      summa_cum_laude_discount_centavos: number;
      start_date: string;
      end_date: string;
      access_expires_at: string;
      schedule_summary?: string | null;
      is_open_for_registration: boolean;
    }) =>
      apiFetch<AdminBatch>("/admin/batches", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "batches"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "kpis"] });
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
    },
  });
}

export function useUpdateBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      batchId,
      payload,
    }: {
      batchId: string;
      payload: Partial<{
        name: string;
        capacity: number;
        tuition_centavos: number;
        min_downpayment_centavos: number;
        cum_laude_discount_centavos: number;
        magna_cum_laude_discount_centavos: number;
        summa_cum_laude_discount_centavos: number;
        start_date: string;
        end_date: string;
        access_expires_at: string;
        schedule_summary: string | null;
        is_open_for_registration: boolean;
      }>;
    }) =>
      apiFetch<AdminBatch>(`/admin/batches/${batchId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "batches"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "kpis"] });
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
    },
  });
}

export function useAdminUsers(search?: string, enabled = true) {
  const qs = toQueryString({ search });
  return useQuery({
    queryKey: ["admin", "users", search ?? ""],
    queryFn: () => apiFetch<AdminStaffUser[]>(`/admin/users${qs}`),
    enabled,
    staleTime: 20_000,
  });
}

export function useCreateAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      email: string;
      full_name: string;
      password: string;
      role: "staff" | "admin";
    }) =>
      apiFetch<AdminStaffUser>("/admin/users", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    },
  });
}

export function useUpdateAdminUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      userId,
      payload,
    }: {
      userId: string;
      payload: Partial<{
        full_name: string;
        role: "staff" | "admin";
        is_active: boolean;
        new_password: string;
      }>;
    }) =>
      apiFetch<AdminStaffUser>(`/admin/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
      void queryClient.invalidateQueries({ queryKey: ["admin", "audit-logs"] });
    },
  });
}

export function useAdminAnnouncements() {
  return useQuery({
    queryKey: ["admin", "announcements"],
    queryFn: () => apiFetch<AdminAnnouncement[]>("/admin/announcements"),
    staleTime: 20_000,
  });
}

export function useCreateAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: {
      batch_id?: string | null;
      program?: ProgramCode | null;
      category: "schedule" | "announcement" | "reminder";
      title: string;
      body: string;
      is_pinned: boolean;
    }) =>
      apiFetch<AdminAnnouncement>("/admin/announcements", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });
}

export function useUpdateAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      announcementId,
      payload,
    }: {
      announcementId: string;
      payload: Partial<{
        batch_id: string | null;
        program: ProgramCode | null;
        category: "schedule" | "announcement" | "reminder";
        title: string;
        body: string;
        is_pinned: boolean;
      }>;
    }) =>
      apiFetch<AdminAnnouncement>(`/admin/announcements/${announcementId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });
}

export function useDeleteAnnouncement() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (announcementId: string) =>
      apiFetch<void>(`/admin/announcements/${announcementId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "announcements"] });
    },
  });
}

export function useAdminAuditLogs(
  params: {
    entity_type?: string;
    action?: string;
    search?: string;
    page?: number;
    page_size?: number;
  },
  enabled = true,
) {
  const qs = toQueryString({
    entity_type: params.entity_type,
    action: params.action,
    search: params.search,
    page: params.page,
    page_size: params.page_size,
  });
  return useQuery({
    queryKey: ["admin", "audit-logs", params],
    queryFn: () => apiFetch<AuditLogListResponse>(`/admin/audit-logs${qs}`),
    enabled,
    staleTime: 10_000,
  });
}
