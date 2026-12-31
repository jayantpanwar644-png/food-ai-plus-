import React, { useCallback, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { HeroSection } from "@/components/landing/HeroSection";
import { HowItWorksSection } from "@/components/landing/HowItWorksSection";
import { ImpactSection } from "@/components/landing/ImpactSection";
import { MissionSection } from "@/components/landing/MissionSection";
import { usePublicRealtime } from "@/hooks/useRealtime";
import { dashboardApi } from "@/services/api";
import type { PublicImpactStats } from "@/types";

export const LandingPage: React.FC = () => {
  const location = useLocation();
  const [stats, setStats] = useState<PublicImpactStats | null>(null);
  const [statsError, setStatsError] = useState(false);

  const loadStats = useCallback(() => {
    dashboardApi
      .publicStats()
      .then((data) => {
        setStats(data);
        setStatsError(false);
      })
      .catch(() => setStatsError(true));
  }, []);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  usePublicRealtime(() => {
    loadStats();
  });

  useEffect(() => {
    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    const targetId = location.hash.replace("#", "");
    const timer = setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [location.hash]);

  return (
    <div className="min-h-screen overflow-x-hidden bg-[#080908] text-[#F5F5F0]">
      <CinematicNavbar />
      <main>
        <HeroSection stats={stats} />
        <ImpactSection stats={stats} error={statsError} />
        <HowItWorksSection />
        <MissionSection />
      </main>
      <DarkFooter />
    </div>
  );
};
