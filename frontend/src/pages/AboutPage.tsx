import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, HeartHandshake, Leaf, ShieldCheck, Sparkles } from "lucide-react";
import { CinematicNavbar } from "@/components/landing/CinematicNavbar";
import { DarkFooter } from "@/components/landing/DarkFooter";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";

export const AboutPage: React.FC = () => (
  <div className="min-h-screen bg-[#080908] text-[#F5F5F0]">
    <CinematicNavbar />
    <main className="mx-auto max-w-5xl px-4 pb-20 pt-28 sm:px-6 sm:pt-32 lg:px-8">
      <div className="max-w-3xl">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
          <Leaf className="h-3.5 w-3.5" /> About FoodBridge AI
        </span>
        <h1 className="mt-4 font-display text-4xl font-bold text-[#F5F5F0] sm:text-5xl">
          Bridging Food Surplus and Community Hunger with Precision.
        </h1>
        <p className="mt-4 text-base leading-relaxed text-stone-400">
          Every day, vast quantities of wholesome, freshly prepared food from hotels, weddings,
          restaurants, and corporate events go unserved while local NGOs struggle to source timely
          nutrition. FoodBridge AI solves this last-mile coordination failure through strict safety
          screening and transparent multi-factor AI matching.
        </p>
      </div>

      <div className="mt-12 grid gap-6 md:grid-cols-3">
        {[
          {
            icon: ShieldCheck,
            title: "Food Safety First",
            body: "Every donation undergoes automated perishability, storage condition, and expiry validation before it ever enters the matching pool.",
          },
          {
            icon: Sparkles,
            title: "Explainable AI Matching",
            body: "Our 5-factor scoring engine evaluates category, quantity, real Haversine distance, freshness window, and pickup feasibility with full score transparency.",
          },
          {
            icon: HeartHandshake,
            title: "Accountable Handoffs",
            body: "Atomic request acceptance eliminates double-booking, and every delivery is tracked across 6 auditable milestones.",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.title}>
              <CardContent className="pt-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-[#F26B27]/15 text-[#F26B27]">
                  <Icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 font-display text-xl font-semibold text-[#F5F5F0]">{card.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-stone-400">{card.body}</p>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-12 rounded-3xl border border-white/10 bg-gradient-to-r from-[#121612] to-[#1B4332]/40 p-8 sm:flex sm:items-center sm:justify-between">
        <div>
          <h3 className="font-display text-2xl font-bold text-[#F5F5F0]">
            Ready to make zero-waste food rescue standard?
          </h3>
          <p className="mt-1 text-sm text-stone-400">
            Join our growing network of responsible donors and frontline NGOs.
          </p>
        </div>
        <Link to="/register" className="mt-4 inline-block sm:mt-0">
          <Button size="lg">
            Get Started Today <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </main>
    <DarkFooter />
  </div>
);
