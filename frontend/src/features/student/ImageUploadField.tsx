import { useEffect, useId, useState } from "react";
import { CheckCircle2, Upload, X, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface ImageUploadFieldProps {
  label: string;
  description?: string;
  helperText?: string;
  badgeText?: string;
  actionLabel?: string;
  actionHint?: string;
  icon?: LucideIcon;
  previewAspect?: "square" | "landscape";
  variant?: "standalone" | "slot";
  hideHeader?: boolean;
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}

const ACCEPTED_TYPES = "image/jpeg,image/png,image/webp";

export function ImageUploadField({
  label,
  description,
  helperText,
  badgeText,
  actionLabel = "Choose image",
  actionHint = "JPG, PNG, or WebP · Max 10 MB",
  icon: Icon = Upload,
  previewAspect = "landscape",
  variant = "standalone",
  hideHeader = false,
  file,
  onChange,
  error,
  required = false,
  disabled = false,
}: ImageUploadFieldProps) {
  const inputId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    setPreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0] ?? null;
    onChange(picked);
    event.target.value = "";
  };

  const handleDragOver = (event: React.DragEvent<HTMLLabelElement>) => {
    if (disabled) return;
    event.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
    if (disabled) return;
    event.preventDefault();
    setIsDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    if (dropped) {
      onChange(dropped);
    }
  };

  const thumbClass =
    previewAspect === "square"
      ? "h-14 w-14 shrink-0 rounded-lg bg-mist-50 object-cover"
      : "h-14 w-20 shrink-0 rounded-lg bg-mist-50 object-cover";

  return (
    <div className={cn("flex flex-col", disabled && "opacity-60")}>
      {!hideHeader &&
        (variant === "slot" ? (
          <div className="flex items-center justify-between gap-2">
            <label htmlFor={inputId} className="text-xs font-semibold text-navy-900">
              {label}
              {required && <span className="ml-0.5 text-crimson-600">*</span>}
            </label>
            {file ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Attached
              </span>
            ) : badgeText ? (
              <span className="text-[11px] font-medium text-navy-500">{badgeText}</span>
            ) : null}
          </div>
        ) : (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={inputId} className="text-sm font-semibold text-navy-900">
                {label}
                {required && <span className="ml-1 text-crimson-600">*</span>}
              </label>
              {file && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Attached
                </span>
              )}
            </div>
            {description && (
              <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-navy-500">
                {description}
              </p>
            )}
          </div>
        ))}

      <input
        id={inputId}
        type="file"
        accept={ACCEPTED_TYPES}
        disabled={disabled}
        onChange={handleFileSelect}
        className="sr-only"
      />

      {file && previewUrl ? (
        <div
          className={cn(
            "flex min-h-[84px] items-center gap-3 rounded-xl border border-emerald-600/30 bg-white px-3.5 py-3 transition duration-150",
            !hideHeader && "mt-2",
          )}
        >
          <img src={previewUrl} alt={label} className={thumbClass} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-navy-900">{file.name}</p>
            <p className="tnum mt-0.5 text-[11px] text-navy-500">
              {(file.size / 1024).toFixed(0)} KB ·{" "}
              <span className="font-medium text-emerald-600">Ready</span>
            </p>
            <label
              htmlFor={inputId}
              className="mt-1 inline-flex min-h-7 cursor-pointer items-center text-xs font-semibold text-gold-600 hover:underline"
            >
              Replace
            </label>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`Remove ${label}`}
            className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-navy-500 transition duration-150 hover:bg-mist-100 hover:text-navy-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            "group flex min-h-[84px] items-center gap-3.5 rounded-xl border border-dashed px-4 py-3.5 text-left transition duration-150",
            !hideHeader && "mt-2",
            disabled
              ? "cursor-not-allowed border-mist-200 bg-mist-50"
              : error
                ? "cursor-pointer border-crimson-600/50 bg-crimson-100/25 hover:border-crimson-600"
                : isDragging
                  ? "cursor-pointer border-gold-500 bg-gold-100/35"
                  : "cursor-pointer border-navy-900/20 bg-white hover:border-gold-500 hover:bg-gold-100/20",
          )}
        >
          <span
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition duration-150",
              error
                ? "bg-crimson-100 text-crimson-600"
                : "bg-mist-50 text-gold-600 group-hover:bg-gold-100",
            )}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <span className="block text-[13px] font-semibold leading-snug text-navy-900">
              {actionLabel}
            </span>
            <span className="mt-0.5 block text-xs leading-snug text-navy-500">
              {actionHint}
            </span>
          </div>
        </label>
      )}

      {helperText && (
        <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-navy-500">
          {helperText}
        </p>
      )}

      {error && <p className="mt-1.5 text-xs font-medium text-crimson-600">{error}</p>}
    </div>
  );
}
