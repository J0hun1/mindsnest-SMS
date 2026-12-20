import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api";
import type {
  PreRegistrationPayload,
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
    mutationFn: (payload: PreRegistrationPayload) =>
      apiFetch<StudentEnrollment>("/student/enrollments", {
        method: "POST",
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["student", "enrollments"] });
      void queryClient.invalidateQueries({ queryKey: ["student", "announcements"] });
      void queryClient.invalidateQueries({ queryKey: ["batches"] });
    },
  });
}
