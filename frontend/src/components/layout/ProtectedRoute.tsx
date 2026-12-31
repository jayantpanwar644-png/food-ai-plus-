import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/context/AuthContext";
import type { UserRole } from "@/types";

interface ProtectedRouteProps {
  allowedRoles?: UserRole[];
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ allowedRoles, children }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#080908]">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#F26B27] border-t-transparent" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    const fallback =
      user.role === "admin"
        ? "/admin/dashboard"
        : user.role === "ngo"
        ? "/ngo/dashboard"
        : user.role === "delivery"
        ? "/delivery/dashboard"
        : "/donor/dashboard";
    return <Navigate to={fallback} replace />;
  }

  return <>{children}</>;
};
