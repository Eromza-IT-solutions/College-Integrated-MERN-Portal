import { Navigate, useLocation, useNavigate } from "react-router-dom";
import Login from "../features/auth/Login";
import { getRoleHome } from "../config/roles";
import { useAuth } from "../hooks/useAuth";

export default function LoginRoute() {
  const { user, login, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname;

  const handleLogin = async (credentials) => {
    const nextUser = await login(credentials);
    if (nextUser.mustChangePassword) {
      navigate("/change-password", { replace: true });
      return;
    }
    navigate(from ?? getRoleHome(nextUser.role), { replace: true });
  };

  if (loading) return null;

  if (user) {
    return <Navigate to={user.mustChangePassword ? "/change-password" : getRoleHome(user.role)} replace />;
  }

  return <Login onLogin={handleLogin} />;
}
