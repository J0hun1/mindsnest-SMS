import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Eye, Maximize2, X } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import type { DocumentUrlInfo } from "@/features/admin/types";
import { apiFetch, apiFetchBlob } from "@/lib/api";

interface SecureDocumentPreviewProps {
  label: string;
  urlEndpoint: string;
  autoLoad?: boolean;
}

export function SecureDocumentPreview({
  label,
  urlEndpoint,
  autoLoad = false,
}: SecureDocumentPreviewProps) {
  const [requested, setRequested] = useState(autoLoad);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [blobSrc, setBlobSrc] = useState<string | null>(null);
  const [blobError, setBlobError] = useState<string | null>(null);
  const [blobLoading, setBlobLoading] = useState(false);

  const urlQuery = useQuery({
    queryKey: ["admin", "doc-url", urlEndpoint],
    queryFn: () => apiFetch<DocumentUrlInfo>(urlEndpoint),
    enabled: requested,
    staleTime: 240_000, // 4 min (< 5-min presigned R2 TTL); never stored in localStorage
    retry: false,
  });

  useEffect(() => {
    const info = urlQuery.data;
    if (!info || !info.requires_auth_header) {
      setBlobSrc(null);
      setBlobError(null);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    setBlobLoading(true);
    setBlobError(null);

    void apiFetchBlob(info.url)
      .then(({ blob }) => {
        if (cancelled) return;
        createdObjectUrl = URL.createObjectURL(blob);
        setBlobSrc(createdObjectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setBlobError("Unable to load document image.");
        }
      })
      .finally(() => {
        if (!cancelled) setBlobLoading(false);
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [urlQuery.data]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setLightboxOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxOpen]);

  const resolvedSrc = urlQuery.data?.requires_auth_header ? blobSrc : (urlQuery.data?.url ?? null);
  const duplicateCount = urlQuery.data?.duplicate_count ?? 0;

  if (!requested) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-xl bg-mist-50 px-3.5 py-2.5">
        <span className="text-xs font-semibold text-navy-900">{label}</span>
        <button
          type="button"
          onClick={() => setRequested(true)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-navy-900 transition duration-150 hover:text-gold-600"
        >
          <Eye className="h-3.5 w-3.5 text-gold-500" />
          View
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-xl bg-mist-50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-navy-900">{label}</span>
        {resolvedSrc && (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold text-gold-600 hover:underline"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Enlarge
          </button>
        )}
      </div>

      {duplicateCount > 0 && (
        <div className="mt-2 flex items-start gap-2 rounded-lg bg-crimson-100 px-3 py-2 text-xs font-medium text-crimson-600">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Duplicate receipt warning: This exact image matches {duplicateCount} other payment
            submission{duplicateCount > 1 ? "s" : ""}.
          </span>
        </div>
      )}

      {(urlQuery.isLoading || blobLoading) && (
        <Skeleton className="mt-2.5 h-40 w-full rounded-lg" />
      )}

      {(urlQuery.isError || blobError) && (
        <p className="mt-2 text-xs font-medium text-crimson-600">
          {blobError ?? "Document could not be loaded."}
        </p>
      )}

      {resolvedSrc && !blobLoading && (
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="mt-2.5 block w-full cursor-zoom-in overflow-hidden rounded-lg bg-white"
        >
          <img
            src={resolvedSrc}
            alt={label}
            className="max-h-56 w-full object-contain"
          />
        </button>
      )}

      {lightboxOpen && resolvedSrc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${label} full preview`}
        >
          <div
            className="relative max-h-[90dvh] w-full max-w-4xl overflow-hidden rounded-2xl bg-white p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 px-1">
              <p className="font-display text-base font-semibold text-navy-900">{label}</p>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-mist-100 text-navy-900 hover:bg-mist-200"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={resolvedSrc}
              alt={label}
              className="max-h-[75dvh] w-full rounded-xl bg-mist-50 object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
