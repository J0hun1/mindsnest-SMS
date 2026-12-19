import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";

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
      const destination =
        signedInUser.role === "student" ? safeTarget : "/admin";
      navigate(destination, { replace: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, refreshSession, searchParams]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-cool-mist px-4 text-deep-navy">
      <div className="w-full max-w-md rounded-2xl border border-border bg-pure-white p-8 text-center shadow-xs">
        {errorMessage ? (
          <>
            <h1 className="text-lg font-bold text-deep-navy">Sign-In Could Not Complete</h1>
            <p className="mt-2 text-sm text-deep-navy-muted">{errorMessage}</p>
            <Link
              to="/"
              className="mt-6 inline-flex items-center justify-center rounded-lg bg-deep-navy px-5 py-2.5 text-sm font-semibold text-pure-white transition hover:bg-deep-navy-muted"
            >
              Return to Portal
            </Link>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-burnished-gold border-t-transparent" />
            <p className="text-sm font-medium text-deep-navy">
              Completing your Mind&apos;s Nest sign-in…
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
