import { useEffect, useId, useState } from "react";
import { ImagePlus, X } from "lucide-react";

import { cn } from "@/lib/utils";

interface ImageUploadFieldProps {
  label: string;
  description: string;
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
  file,
  onChange,
  error,
  required = false,
  disabled = false,
}: ImageUploadFieldProps) {
  const inputId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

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

  return (
    <div className={cn("flex flex-col", disabled && "opacity-60")}>
      <label htmlFor={inputId} className="block text-[13px] font-semibold text-navy-900">
        {label}
        {required && <span className="ml-1 text-crimson-600">*</span>}
      </label>

      <input
        id={inputId}
        type="file"
        accept={ACCEPTED_TYPES}
        disabled={disabled}
        onChange={handleFileSelect}
        className="sr-only"
      />

      {file && previewUrl ? (
        <div className="mt-2 flex h-28 items-center gap-3.5 rounded-xl border border-navy-900/15 bg-mist-50 px-3.5">
          <img
            src={previewUrl}
            alt={label}
            className="h-16 w-16 shrink-0 rounded-lg border border-navy-900/10 bg-white object-cover"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-navy-900">{file.name}</p>
            <p className="tnum mt-0.5 text-[11px] text-navy-500">
              {(file.size / 1024).toFixed(0)} KB · Ready to upload
            </p>
            <label
              htmlFor={inputId}
              className="mt-1.5 inline-block cursor-pointer text-xs font-semibold text-gold-600 hover:underline"
            >
              Replace image
            </label>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label={`Remove ${label}`}
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full text-navy-500 transition duration-150 hover:bg-mist-200 hover:text-navy-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className={cn(
            "mt-2 flex h-28 flex-col items-center justify-center rounded-xl border border-dashed px-4 text-center transition duration-150",
            disabled
              ? "cursor-not-allowed border-mist-200 bg-mist-50"
              : error
                ? "cursor-pointer border-crimson-600/50 bg-crimson-100/30 hover:border-crimson-600"
                : "cursor-pointer border-navy-900/20 bg-mist-50/70 hover:border-gold-500 hover:bg-gold-100/25",
          )}
        >
          <ImagePlus className="h-5 w-5 text-gold-500" aria-hidden="true" />
          <span className="mt-2 text-xs font-semibold text-navy-900">
            Choose image (JPG, PNG, or WebP)
          </span>
          <span className="mt-0.5 text-[11px] text-navy-500">Maximum size 10 MB</span>
        </label>
      )}

      <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-navy-500">
        {description}
      </p>

      {error && <p className="mt-1.5 text-xs font-medium text-crimson-600">{error}</p>}
    </div>
  );
}
