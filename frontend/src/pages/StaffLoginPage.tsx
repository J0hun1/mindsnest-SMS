import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, GraduationCap, Lock } from "lucide-react";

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
    <div className="flex min-h-screen flex-col items-center justify-center bg-cool-mist px-4 py-12 text-deep-navy">
      <div className="w-full max-w-md rounded-2xl border border-border bg-pure-white p-8 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-deep-navy text-burnished-gold">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-deep-navy">Staff &amp; Admin Sign In</h1>
            <p className="text-xs text-deep-navy-muted">Mind&apos;s Nest Review Center Davao</p>
          </div>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mt-5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700"
          >
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-4" noValidate>
          <div>
            <label htmlFor="email" className="block text-xs font-semibold text-deep-navy">
              Email Address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              placeholder="registrar@mnrcdavao.com"
              className="mt-1.5 w-full rounded-lg border border-border bg-pure-white px-3.5 py-2.5 text-sm text-deep-navy outline-none transition focus:border-burnished-gold"
              {...register("email")}
            />
            {errors.email && (
              <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="password" className="block text-xs font-semibold text-deep-navy">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              placeholder="••••••••••••"
              className="mt-1.5 w-full rounded-lg border border-border bg-pure-white px-3.5 py-2.5 text-sm text-deep-navy outline-none transition focus:border-burnished-gold"
              {...register("password")}
            />
            {errors.password && (
              <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-deep-navy px-4 py-2.5 text-sm font-semibold text-pure-white transition hover:bg-deep-navy-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Lock className="h-4 w-4 text-burnished-gold" />
            {isSubmitting ? "Signing in…" : "Sign In"}
          </button>
        </form>

        <div className="mt-6 border-t border-border pt-4 text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-deep-navy-muted transition hover:text-deep-navy"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Student Pre-Registration Portal
          </Link>
        </div>
      </div>
    </div>
  );
}
