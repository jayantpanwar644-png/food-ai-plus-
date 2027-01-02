import React from "react";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "@/context/AuthContext";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AboutPage } from "@/pages/AboutPage";
import { AdminDashboardPage } from "@/pages/AdminDashboardPage";
import { ContactPage } from "@/pages/ContactPage";
import { DeliveryDashboardPage } from "@/pages/DeliveryDashboardPage";
import { DonateFoodPage } from "@/pages/DonateFoodPage";
import { DonationDetailsPage } from "@/pages/DonationDetailsPage";
import { DonorDashboardPage } from "@/pages/DonorDashboardPage";
import { FeedbackPage } from "@/pages/FeedbackPage";
import { HistoryPage } from "@/pages/HistoryPage";
import { LandingPage } from "@/pages/LandingPage";
import { LoginPage } from "@/pages/LoginPage";
import { MatchesPage } from "@/pages/MatchesPage";
import { NGODashboardPage } from "@/pages/NGODashboardPage";
import { NGORequirementsPage } from "@/pages/NGORequirementsPage";
import { NotFoundPage } from "@/pages/NotFoundPage";
import { NotificationsPage } from "@/pages/NotificationsPage";
import { ProfilePage } from "@/pages/ProfilePage";
import { ReceiveFoodPage } from "@/pages/ReceiveFoodPage";
import { RegisterPage } from "@/pages/RegisterPage";
import { TrackingPage } from "@/pages/TrackingPage";

export const App: React.FC = () => (
  <AuthProvider>
    <BrowserRouter>
      <Routes>
        {/* Public Pages */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />

        {/* Donor-only Routes */}
        <Route
          path="/donor/dashboard"
          element={
            <ProtectedRoute allowedRoles={["donor"]}>
              <DonorDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/donate"
          element={
            <ProtectedRoute allowedRoles={["donor"]}>
              <DonateFoodPage />
            </ProtectedRoute>
          }
        />

        {/* NGO-only Routes */}
        <Route
          path="/ngo/dashboard"
          element={
            <ProtectedRoute allowedRoles={["ngo"]}>
              <NGODashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ngo/receive"
          element={
            <ProtectedRoute allowedRoles={["ngo", "admin"]}>
              <ReceiveFoodPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/ngo/requirements"
          element={
            <ProtectedRoute allowedRoles={["ngo"]}>
              <NGORequirementsPage />
            </ProtectedRoute>
          }
        />

        {/* Delivery-only Routes */}
        <Route
          path="/delivery/dashboard"
          element={
            <ProtectedRoute allowedRoles={["delivery"]}>
              <DeliveryDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Admin-only Routes */}
        <Route
          path="/admin/dashboard"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />

        {/* Shared Authenticated Routes */}
        <Route
          path="/matches"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "admin"]}>
              <MatchesPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/donations/:id"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "admin"]}>
              <DonationDetailsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tracking"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <TrackingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/tracking/:id"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <TrackingPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <ProfilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/history"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <HistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/notifications"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <NotificationsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/feedback"
          element={
            <ProtectedRoute allowedRoles={["donor", "ngo", "delivery", "admin"]}>
              <FeedbackPage />
            </ProtectedRoute>
          }
        />

        {/* 404 */}
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  </AuthProvider>
);

export default App;
