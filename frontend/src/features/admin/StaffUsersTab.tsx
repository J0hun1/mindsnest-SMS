import { useState } from "react";
import { KeyRound, Plus } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { StatusBadge } from "@/components/ui/StatusBadge";
import {
  useAdminUsers,
  useCreateAdminUser,
  useUpdateAdminUser,
} from "@/features/admin/hooks";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/api";

const INPUT_CLASS =
  "mt-1 h-11 w-full rounded-xl border border-mist-200 bg-white px-3 text-base text-navy-900 focus:border-gold-500 sm:text-sm";

export function StaffUsersTab() {
  const { user: currentUser } = useAuth();
  const usersQuery = useAdminUsers();
  const createUser = useCreateAdminUser();
  const updateUser = useUpdateAdminUser();

  const [showCreate, setShowCreate] = useState(false);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"staff" | "admin">("staff");
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFeedback(null);
    try {
      await createUser.mutateAsync({
        email: email.trim(),
        full_name: fullName.trim(),
        password,
        role,
      });
      setEmail("");
      setFullName("");
      setPassword("");
      setRole("staff");
      setShowCreate(false);
      setFeedback("Account created and logged to audit trail.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to create user account.");
    }
  };

  const handleResetPassword = async (userId: string) => {
    if (newPassword.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    setError(null);
    try {
      await updateUser.mutateAsync({ userId, payload: { new_password: newPassword } });
      setResetUserId(null);
      setNewPassword("");
      setFeedback("Password reset and active sessions revoked.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Unable to reset password.");
    }
  };

  return (
    <section className="surface-card rounded-[20px] p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-navy-900/10 pb-5">
        <div>
          <h2 className="font-display text-[22px] font-semibold leading-[28px] tracking-[-0.015em] text-navy-900">
            Staff &amp; Admin Accounts
          </h2>
          <p className="mt-0.5 text-xs text-navy-500">
            Create registrar logins, toggle account access, and rotate passwords. Every change is
            audited.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setShowCreate((prev) => !prev);
            setError(null);
          }}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-navy-900 px-4 text-xs font-semibold text-white hover:bg-navy-800"
        >
          <Plus className="h-3.5 w-3.5 text-gold-400" />
          Add Staff / Admin
        </button>
      </div>

      {error && (
        <p className="mt-4 rounded-xl bg-crimson-100 px-4 py-3 text-xs font-medium text-crimson-600">
          {error}
        </p>
      )}
      {feedback && (
        <p className="mt-4 rounded-xl bg-emerald-100 px-4 py-3 text-xs font-medium text-emerald-600">
          {feedback}
        </p>
      )}

      {showCreate && (
        <form onSubmit={handleCreate} className="mt-5 space-y-4 rounded-2xl bg-mist-50 p-4 sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="staff-create-name" className="block text-xs font-semibold text-navy-900">
                Full Name
              </label>
              <input
                id="staff-create-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Front Desk Registrar"
                className={INPUT_CLASS}
                required
              />
            </div>
            <div>
              <label
                htmlFor="staff-create-email"
                className="block text-xs font-semibold text-navy-900"
              >
                Email Address
              </label>
              <input
                id="staff-create-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="registrar@mnrcdavao.com"
                className={INPUT_CLASS}
                required
              />
            </div>
            <div>
              <label htmlFor="staff-create-role" className="block text-xs font-semibold text-navy-900">
                Role
              </label>
              <select
                id="staff-create-role"
                value={role}
                onChange={(e) => setRole(e.target.value as "staff" | "admin")}
                className={INPUT_CLASS}
              >
                <option value="staff">Staff (Queue, Payments, Honors, Export)</option>
                <option value="admin">Admin (Full Control + Void + Audit Logs)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="staff-create-password"
                className="block text-xs font-semibold text-navy-900"
              >
                Initial Password (min 8 chars)
              </label>
              <input
                id="staff-create-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                className={INPUT_CLASS}
                required
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-11 cursor-pointer rounded-full px-4 text-xs font-semibold text-navy-500 hover:bg-white/70"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createUser.isPending}
              className="min-h-11 cursor-pointer rounded-full bg-navy-900 px-5 text-xs font-semibold text-white disabled:opacity-60"
            >
              {createUser.isPending ? "Creating…" : "Create Account"}
            </button>
          </div>
        </form>
      )}

      {usersQuery.isLoading ? (
        <div className="mt-6 space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : (
        <div className="mt-5 divide-y divide-navy-900/10">
          {usersQuery.data?.map((account) => {
            const isSelf = account.id === currentUser?.id;
            return (
              <div key={account.id} className="space-y-3 py-4">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-navy-900">{account.full_name}</p>
                      <StatusBadge
                        tone={account.role === "admin" ? "gold" : "navy"}
                        label={account.role === "admin" ? "Admin" : "Staff"}
                        withDot={false}
                      />
                      <StatusBadge
                        tone={account.is_active ? "emerald" : "crimson"}
                        label={account.is_active ? "Active" : "Deactivated"}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-navy-500">{account.email}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setResetUserId(resetUserId === account.id ? null : account.id)
                      }
                      className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full bg-mist-50 px-3.5 text-xs font-semibold text-navy-900 hover:bg-mist-100"
                    >
                      <KeyRound className="h-3.5 w-3.5 text-gold-500" />
                      Reset Password
                    </button>
                    {!isSelf && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            void updateUser.mutateAsync({
                              userId: account.id,
                              payload: { role: account.role === "admin" ? "staff" : "admin" },
                            })
                          }
                          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-mist-50 px-3.5 text-xs font-semibold text-navy-900 hover:bg-mist-100"
                        >
                          Make {account.role === "admin" ? "Staff" : "Admin"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void updateUser.mutateAsync({
                              userId: account.id,
                              payload: { is_active: !account.is_active },
                            })
                          }
                          className="inline-flex min-h-11 cursor-pointer items-center rounded-full bg-mist-50 px-3.5 text-xs font-semibold text-crimson-600 hover:bg-crimson-100"
                        >
                          {account.is_active ? "Deactivate" : "Reactivate"}
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {resetUserId === account.id && (
                  <div className="flex flex-col gap-2 rounded-xl bg-mist-50 p-3 sm:flex-row">
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (min 8 chars)"
                      minLength={8}
                      className={`${INPUT_CLASS} mt-0 flex-1`}
                    />
                    <button
                      type="button"
                      onClick={() => void handleResetPassword(account.id)}
                      className="h-11 cursor-pointer rounded-xl bg-navy-900 px-4 text-xs font-semibold text-white"
                    >
                      Save Password
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
