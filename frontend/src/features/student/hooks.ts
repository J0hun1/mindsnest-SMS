import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api";
import type {
  PreRegistrationSubmission,
  StudentAnnouncement,
  StudentEnrollment,
} from "@/features/student/types";

export function useStudentEnrollments() {
  return useQuery({
    queryKey: ["student", "enrollments"],
    queryFn: () => apiFetch<StudentEnrollment[]>("/student/enrollments"),
    staleTime: 20_000,
  });
}

export function useStudentAnnouncements() {
  return useQuery({
    queryKey: ["student", "announcements"],
    queryFn: () => apiFetch<StudentAnnouncement[]>("/student/announcements"),
    staleTime: 60_000,
  });
}

export function useCreateEnrollment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      payload,
      idPhoto,
      validId,
      validIdBack,
      signature,
      paymentProof,
    }: PreRegistrationSubmission) => {
      const formData = new FormData();
      formData.append("payload", JSON.stringify(payload));
      formData.append("id_photo", idPhoto);
      formData.append("valid_id", validId);
      if (validIdBack) {
        formData.append("valid_id_back", validIdBack);
      }
      formData.append("signature", signature);
      if (paymentProof) {
        formData.append("payment_proof", paymentProof);
      }
      return apiFetch<StudentEnrollment>("/student/enrollments", {
        method: "POST",
        body: formData,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["student", "enrollments"] });
      void queryClient.invalidateQueries({ queryKey: ["student", "announcements"] });
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
    },
  });
}
