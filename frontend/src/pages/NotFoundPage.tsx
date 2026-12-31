import React from "react";
import { Link } from "react-router-dom";
import { Compass } from "lucide-react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { Button } from "@/components/ui/Button";

export const NotFoundPage: React.FC = () => (
  <div className="flex min-h-screen flex-col bg-[#080908] text-[#F5F5F0]">
    <CinematicNavbar />
    <div className="mx-auto flex max-w-lg flex-1 flex-col items-center justify-center px-4 py-32 text-center">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-white/10 bg-[#F26B27]/15 text-[#F26B27]">
        <Compass className="h-8 w-8" />
      </div>
      <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#F26B27]">Error 404</p>
      <h1 className="mt-2 font-display text-4xl font-bold text-[#F5F5F0]">Page Not Found</h1>
      <p className="mt-3 text-sm text-stone-400">
        The route you requested does not exist or may have moved.
      </p>
      <Link to="/" className="mt-7">
        <Button size="lg">Return Home</Button>
      </Link>
    </div>
    <DarkFooter />
  </div>
);
