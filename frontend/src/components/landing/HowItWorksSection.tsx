import React from "react";
import { motion } from "framer-motion";
import { CalendarCheck2, Cpu, HeartHandshake, Utensils } from "lucide-react";

const STEPS = [
  {
    num: "01",
    title: "Donate Surplus Food",
    desc: "Restaurants, hotels, and event organizers list available surplus food with quantities, photos, and safe consumption deadlines.",
    icon: Utensils,
    tag: "Donor Intake",
  },
  {
    num: "02",
    title: "AI Finds a Match",
    desc: "FoodBridge AI scores food category, quantity, Haversine distance, freshness window, and pickup feasibility in real time.",
    icon: Cpu,
    tag: "5-Factor Engine",
  },
  {
    num: "03",
    title: "Connect and Collect",
    desc: "Verified NGOs accept compatible donations with atomic anti-double-booking locks and schedule immediate volunteer pickups.",
    icon: CalendarCheck2,
    tag: "Verified Handoff",
  },
  {
    num: "04",
    title: "Feed More People",
    desc: "Wholesome meals reach families, shelters, and underprivileged communities with a complete 6-stage tracking audit trail.",
    icon: HeartHandshake,
    tag: "Community Impact",
  },
];

export const HowItWorksSection: React.FC = () => (
  <section id="how-it-works" className="relative scroll-mt-20 bg-[#080908] py-20 lg:py-28">
    <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
      <motion.div
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5 }}
        className="mx-auto max-w-2xl text-center"
      >
        <span className="inline-block rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-emerald-400">
          Intelligent Rescue Pipeline
        </span>
        <h2 className="mt-3 font-display text-3xl font-bold text-[#F5F5F0] sm:text-4xl lg:text-5xl">
          How FoodBridge AI Works
        </h2>
        <p className="mt-4 text-sm leading-relaxed text-stone-400 sm:text-base">
          From commercial kitchen surplus to community dining tables in four seamless, safety-verified stages.
        </p>
      </motion.div>

      <div className="mt-14 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, idx) => {
          const Icon = step.icon;
          return (
            <motion.div
              key={step.num}
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: idx * 0.1 }}
              className="group relative flex flex-col justify-between rounded-2xl border border-white/10 bg-[#101210] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#F26B27]/50 hover:shadow-[0_12px_40px_-12px_rgba(242,107,39,0.2)]"
            >
              <div>
                <div className="flex items-center justify-between">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-[#1B4332]/70 to-black text-emerald-400 transition-colors group-hover:from-[#F26B27]/30 group-hover:text-[#F26B27]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span className="font-display text-3xl font-bold text-white/10 transition-colors group-hover:text-[#F26B27]/40">
                    {step.num}
                  </span>
                </div>

                <span className="mt-5 inline-block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#F26B27]">
                  {step.tag}
                </span>
                <h3 className="mt-1.5 font-display text-xl font-semibold text-[#F5F5F0]">
                  {step.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-stone-400">{step.desc}</p>
              </div>

              <div className="mt-6 h-px w-full bg-gradient-to-r from-[#F26B27]/40 via-emerald-500/20 to-transparent opacity-40 transition-opacity group-hover:opacity-100" />
            </motion.div>
          );
        })}
      </div>
    </div>
  </section>
);
