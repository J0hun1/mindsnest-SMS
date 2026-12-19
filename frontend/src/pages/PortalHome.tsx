import { useQuery } from "@tanstack/react-query";
import { ShieldCheck, GraduationCap, ArrowRight } from "lucide-react";

import { apiFetch, SYNAPSE_APP_URL } from "@/lib/api";

interface HealthResponse {
  status: string;
  service: string;
  schema_name: string;
}

export function PortalHome() {
  const healthQuery = useQuery({
    queryKey: ["health", "live"],
    queryFn: () => apiFetch<HealthResponse>("/health/live"),
    retry: false,
  });

  return (
    <div className="min-h-screen bg-cool-mist text-deep-navy">
      <header className="border-b border-border bg-pure-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-deep-navy text-burnished-gold">
              <GraduationCap className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight text-deep-navy">
                Mind&apos;s Nest Review Center Davao
              </p>
              <p className="text-xs text-deep-navy-muted">
                PNLE &amp; RTLE Face-to-Face Student Portal · Est. 2009
              </p>
            </div>
          </div>

          <a
            href={SYNAPSE_APP_URL}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-pure-white px-3.5 py-2 text-xs font-medium text-deep-navy transition hover:border-burnished-gold"
          >
            Synapse Platform
            <ArrowRight className="h-3.5 w-3.5 text-burnished-gold-dark" />
          </a>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-16">
        <div className="rounded-2xl border border-border bg-pure-white p-8 shadow-xs sm:p-10">
          <span className="inline-flex items-center gap-2 rounded-full border border-burnished-gold/40 bg-burnished-gold/10 px-3 py-1 text-xs font-semibold text-burnished-gold-dark">
            <ShieldCheck className="h-3.5 w-3.5" />
            Face-to-Face (F2F) Review Enrollment
          </span>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-deep-navy sm:text-4xl">
            Pre-Register for Your Licensure Review Batch
          </h1>

          <p className="mt-3 max-w-2xl text-base leading-relaxed text-deep-navy-muted">
            Reserve your seat for upcoming Nursing (PNLE) and Respiratory Therapy (RTLE)
            face-to-face review batches in Davao. Verify your payment receipt once to unlock
            instant access to the Synapse Adaptive Review Platform.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled
              className="inline-flex cursor-not-allowed items-center gap-2 rounded-lg bg-deep-navy px-5 py-3 text-sm font-semibold text-pure-white opacity-90"
            >
              Continue with Google (Milestone 1)
            </button>
            <span className="text-xs text-deep-navy-muted">
              API status:{" "}
              <strong className="font-semibold text-deep-navy">
                {healthQuery.isSuccess
                  ? `${healthQuery.data.status} (${healthQuery.data.schema_name})`
                  : healthQuery.isLoading
                    ? "checking..."
                    : "offline (start backend)"}
              </strong>
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
