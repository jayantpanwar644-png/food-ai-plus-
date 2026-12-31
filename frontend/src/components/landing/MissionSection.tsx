import React from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, Building2, HeartHandshake, ShieldCheck } from "lucide-react";

export const MissionSection: React.FC = () => (
  <section id="mission" className="relative scroll-mt-20 overflow-hidden border-t border-white/10 bg-[#0B0D0B] py-20 lg:py-28">
    <div className="pointer-events-none absolute -left-32 top-1/2 h-96 w-96 -translate-y-1/2 rounded-full bg-[#1B4332]/25 blur-[120px]" />

    <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        whileInView={{ opacity: 1, scale: 1 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6 }}
        className="relative lg:col-span-6"
      >
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#121412] shadow-[0_24px_80px_-20px_rgba(0,0,0,0.9)]">
          <img
            src="/images/mission-food.jpg"
            alt="Wholesome freshly prepared surplus meals ready for community distribution"
            className="h-[340px] w-full object-cover sm:h-[420px]"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080908] via-transparent to-black/20" />
          <div className="absolute bottom-5 left-5 right-5 flex items-center justify-between rounded-2xl border border-white/15 bg-black/65 px-4 py-3 backdrop-blur-md">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <div>
                <p className="text-xs font-semibold text-[#F5F5F0]">100% Safety-Screened Surplus</p>
                <p className="text-[11px] text-stone-400">Temperature, storage & expiry checked before matching</p>
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.6, delay: 0.1 }}
        className="lg:col-span-6"
      >
        <span className="inline-block rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
          Our Mission
        </span>
        <h2 className="mt-4 font-display text-3xl font-bold leading-tight text-[#F5F5F0] sm:text-4xl lg:text-5xl">
          Every Meal Matters.{" "}
          <span className="text-[#F26B27]">Every Connection Counts.</span>
        </h2>
        <p className="mt-5 text-sm leading-relaxed text-stone-300 sm:text-base">
          Tonnes of freshly prepared, nourishing food go untouched after banquets, hotel buffets,
          and corporate events — while community kitchens across the same city struggle to meet daily need.
        </p>
        <p className="mt-4 text-sm leading-relaxed text-stone-400 sm:text-base">
          FoodBridge AI eliminates manual phone chains and guesswork. By combining strict perishability
          guardrails with real-time geographic matching, we make surplus food distribution fast,
          dignified, and measurably impactful.
        </p>

        {/* Partners / Ecosystem Strip */}
        <div id="partners" className="mt-8 grid scroll-mt-24 gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <Building2 className="h-5 w-5 text-[#F26B27]" />
            <h3 className="mt-2 text-sm font-semibold text-[#F5F5F0]">Hospitality & Event Donors</h3>
            <p className="mt-1 text-xs text-stone-400">
              Hotels, wedding caterers, restaurants & corporate kitchens.
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <HeartHandshake className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-2 text-sm font-semibold text-[#F5F5F0]">Frontline NGOs & Shelters</h3>
            <p className="mt-1 text-xs text-stone-400">
              Charitable kitchens, orphanages & neighborhood food drives.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap gap-4">
          <Link
            to="/register?role=donor"
            className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#F26B27] to-[#D95516] px-6 py-3 text-xs font-semibold text-white shadow-[0_0_24px_rgba(242,107,39,0.4)] transition-transform hover:scale-[1.02]"
          >
            Join as Donor Partner <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            to="/about"
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-xs font-semibold text-[#F5F5F0] transition-colors hover:border-white/30"
          >
            Read Our Safety Charter
          </Link>
        </div>
      </motion.div>
    </div>
  </section>
);
