import { useQuery } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api";
import type { ProgramCode, PublicBatch } from "@/features/batches/types";

export function useOpenBatches(program?: ProgramCode) {
  const query = program ? `?program=${program}` : "";
  return useQuery({
    queryKey: ["batches", "open", program ?? "ALL"],
    queryFn: () => apiFetch<PublicBatch[]>(`/batches${query}`, { skipAuthRefresh: true }),
    staleTime: 10_000,
    refetchOnWindowFocus: true,
  });
}
