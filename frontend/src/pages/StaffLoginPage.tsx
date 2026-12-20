import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, Lock } from "lucide-react";

import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/api";

const staffLoginSchema = z.object({
  email: z.string().email("Enter a valid staff or admin email address."),
  password: z.string().min(1, "Password is required."),
});

type StaffLoginForm = z.infer<typeof staffLoginSchema>;

export function StaffLoginPage() {
  const { loginWithPassword } = useAuth();
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StaffLoginForm>({
    resolver: zodResolver(staffLoginSchema),
  });

  const onSubmit = async (values: StaffLoginForm) => {
    setServerError(null);
    try {
      const user = await loginWithPassword(values.email, values.password);
      navigate(user.role === "student" ? "/dashboard" : "/admin", { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError("Unable to sign in right now. Please check your connection.");
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-mist-50 px-4 py-12 text-navy-900">
      <div className="surface-card animate-surface w-full max-w-md rounded-[20px] p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <img
            src="/logos/mnrc_logo.png"
            alt="Mind's Nest Review Center Davao"
            className="h-12 w-12 shrink-0 object-contain"
          />
          <div>
            <h1 className="font-display text-[22px] font-semibold leading-tight text-navy-900">
              Staff &amp; Admin Sign In
            </h1>
            <p className="font-display text-xs italic text-navy-500">
              Mind&apos;s Nest Review Center · Est. 2009 · Davao
            </p>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mt-5 rounded-xl bg-crimson-100 px-4 py-3 text-xs font-medium text-crimson-600"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="block text-[13px] font-semibold text-navy-900">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="username"
              placeholder="registrar@mnrcdavao.com"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("email")}
            />
            {errors.email && (
              <p className="mt-1 text-xs font-medium text-crimson-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-semibold text-navy-900">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••••"
              className="mt-1.5 min-h-11 w-full rounded-xl border border-mist-200 bg-white px-3.5 py-2.5 text-base text-navy-900 transition duration-150 focus:border-gold-500 sm:text-[15px]"
              {...register("password")}
            />
            {errors.password && (
              <p className="mt-1 text-xs font-medium text-crimson-600">
                {errors.password.message}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-2 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-navy-900 px-5 py-3 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock className="h-4 w-4 text-gold-400" />
            {isSubmitting ? "Signing in…" : "Sign In to Desk"}
          </button>
        </form>

        <div className="mt-6 border-t border-navy-900/10 pt-4 text-center">
          <Link
            to="/"
            className="inline-flex min-h-10 items-center gap-1.5 text-xs font-medium text-navy-500 transition duration-150 hover:text-navy-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Student Pre-Registration Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
