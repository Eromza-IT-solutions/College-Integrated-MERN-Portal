import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff, Loader2, Lock } from "lucide-react";
import { changePassword } from "../../services/authService";
import { useAuth } from "../../hooks/useAuth";
import { getRoleHome } from "../../config/roles";

// Accounts created by an admin start with a temporary password, and the server refuses every data request
// (403 PASSWORD_CHANGE_REQUIRED) until the user sets their own. Users are sent here after signing in.
// Same look as the Reset password page.
export default function ChangePassword() {
  const { user, loading: authLoading, refresh, logout } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [show, setShow] = useState({});
  const toggle = (name) => setShow((prev) => ({ ...prev, [name]: !prev[name] }));

  if (authLoading) return null;
  if (!user) return <Navigate to="/login" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    if (!currentPassword) {
      setError("Enter your current (temporary) password.");
      return;
    }
    if (!password) {
      setError("Enter a new password.");
      return;
    }
    if (password !== confirm) {
      setError("The two passwords do not match.");
      return;
    }
    try {
      setLoading(true);
      await changePassword({ currentPassword, newPassword: password });
      const updated = await refresh(); // the server has cleared mustChangePassword
      navigate(getRoleHome(updated?.role ?? user.role), { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate("/login", { replace: true });
  };

  const field = "flex h-12 items-center gap-3 rounded-lg border border-slate-300 px-4 focus-within:border-[#8f0014]";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#14234b] px-4 py-16 font-['Poppins',sans-serif]">
      <section className="w-full max-w-md rounded-3xl bg-white p-8 shadow-2xl">
        <h1 className="text-2xl font-bold text-[#14234b]">Change password</h1>
        <p className="mt-2 text-sm text-slate-500">
          {user.mustChangePassword
            ? "Your account was created with a temporary password. Choose your own password to continue."
            : "Choose a new password for your account."}
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          <div className={field}>
            <Lock size={18} className="text-slate-400" />
            <input
              type={show.current ? "text" : "password"}
              aria-label="Current password"
              placeholder="Current password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="h-full w-full bg-transparent text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => toggle("current")}
              aria-label={show.current ? "Hide current password" : "Show current password"}
              className="shrink-0 rounded p-1 text-slate-400 transition hover:text-[#8f0014] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8f0014]"
            >
              {show.current ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <p className="text-sm text-slate-500">
            Use 12-128 characters, mixing letters, numbers and symbols.
          </p>
          <div className={field}>
            <Lock size={18} className="text-slate-400" />
            <input
              type={show.password ? "text" : "password"}
              aria-label="New password"
              placeholder="New password"
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-full w-full bg-transparent text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => toggle("password")}
              aria-label={show.password ? "Hide new password" : "Show new password"}
              className="shrink-0 rounded p-1 text-slate-400 transition hover:text-[#8f0014] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8f0014]"
            >
              {show.password ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <div className={field}>
            <Lock size={18} className="text-slate-400" />
            <input
              type={show.confirm ? "text" : "password"}
              aria-label="Confirm new password"
              placeholder="Confirm new password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="h-full w-full bg-transparent text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => toggle("confirm")}
              aria-label={show.confirm ? "Hide confirm new password" : "Show confirm new password"}
              className="shrink-0 rounded p-1 text-slate-400 transition hover:text-[#8f0014] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#8f0014]"
            >
              {show.confirm ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-red-600">
              {error}
            </p>
          ) : null}
          <button
            type="submit"
            disabled={loading}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-[#8f0014] text-sm font-semibold text-white disabled:opacity-60"
          >
            {loading ? <Loader2 size={18} className="animate-spin" /> : null}
            Change password
          </button>
        </form>

        <button
          type="button"
          onClick={handleSignOut}
          className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[#8f0014] hover:underline"
        >
          <ArrowLeft size={14} /> Sign out
        </button>
      </section>
    </main>
  );
}
