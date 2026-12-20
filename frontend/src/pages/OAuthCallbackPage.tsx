import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

import { Skeleton } from "@/components/ui/Skeleton";
import { useAuth } from "@/features/auth/AuthContext";

const ERROR_MESSAGES: Record<string, string> = {
  google_oauth_cancelled: "Google sign-in was cancelled before completion.",
  invalid_oauth_state: "Your sign-in session expired. Please try signing in again.",
  google_email_unverified: "Your Google account email must be verified to continue.",
  account_inactive: "Your account has been deactivated. Please contact the Davao office.",
};

export function OAuthCallbackPage() {
  const [searchParams] = useSearchParams();
  const { refreshSession } = useAuth();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    const errorCode = searchParams.get("error");
    if (errorCode) {
      setErrorMessage(
        ERROR_MESSAGES[errorCode] ??
          "Unable to complete Google sign-in. Please try again.",
      );
      return;
    }

    const redirectParam = searchParams.get("redirect_to") || "/dashboard";
    const safeTarget =
      redirectParam.startsWith("/") && !redirectParam.startsWith("//")
        ? redirectParam
        : "/dashboard";

    let cancelled = false;
    (async () => {
      const signedInUser = await refreshSession();
      if (cancelled) return;
      if (!signedInUser) {
        setErrorMessage("Could not establish your session cookie. Please try signing in again.");
        return;
      }
      const destination = signedInUser.role === "student" ? safeTarget : "/admin";
      navigate(destination, { replace: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, refreshSession, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-mist-50 px-4 text-navy-900">
      <div className="surface-card w-full max-w-md rounded-[20px] p-8 text-center">
        {errorMessage ? (
          <>
            <h1 className="font-display text-xl font-semibold text-navy-900">
              Sign-In Could Not Complete
            </h1>
            <p className="mt-2 text-sm text-navy-500">{errorMessage}</p>
            <Link
              to="/"
              className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-navy-900 px-6 py-2.5 text-sm font-semibold text-white transition duration-150 hover:bg-navy-800"
            >
              Return to Portal
            </Link>
          </>
        ) : (
          <div className="space-y-4 py-2">
            <Skeleton className="mx-auto h-6 w-48" />
            <p className="text-sm font-medium text-navy-500">
              Completing your Mind&apos;s Nest sign-in…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
