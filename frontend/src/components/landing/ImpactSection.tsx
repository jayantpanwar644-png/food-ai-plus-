import React, { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";
import { CheckCircle2, HeartHandshake, Scale, Users } from "lucide-react";
import type { PublicImpactStats } from "@/types";

interface ImpactSectionProps {
  stats: PublicImpactStats | null;
  error: boolean;
}

const AnimatedCounter: React.FC<{ target: number; suffix?: string }> = ({ target, suffix = "" }) => {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: "-40px" });
  const reduceMotion = useReducedMotion();
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    if (!inView) return;
    if (reduceMotion || target === 0) {
      setDisplay(target);
      return;
    }

    const duration = 1100;
    const start = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        setDisplay(target);
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, target, reduceMotion]);

  return (
    <span ref={ref}>
      {display.toLocaleString()}
      {suffix}
    </span>
  );
};

export const ImpactSection: React.FC<ImpactSectionProps> = ({ stats, error }) => {
  const cards = [
    {
      label: "Total Food Donated",
      value: stats ? Math.round(stats.total_food_saved_kg) : 0,
      suffix: " kg",
      sub: "Surplus rescued & validated in DB",
      icon: Scale,
      accent: "text-[#F26B27]",
    },
    {
      label: "NGOs Connected",
      value: stats ? stats.active_ngos_count : 0,
      suffix: "",
      sub: `${stats?.active_donors_count ?? 0} verified food donors active`,
      icon: HeartHandshake,
      accent: "text-emerald-400",
    },
    {
      label: "Successful Donations",
      value: stats ? stats.completed_donations_count : 0,
      suffix: "",
      sub: `${stats?.total_donations_count ?? 0} total donations logged`,
      icon: CheckCircle2,
      accent: "text-[#F26B27]",
    },
    {
      label: "People Fed",
      value: stats ? stats.total_meals_served : 0,
      suffix: "",
      sub: "Meals served from verified records",
      icon: Users,
      accent: "text-emerald-400",
    },
  ];

  return (
    <section id="impact" className="relative scroll-mt-20 border-t border-white/10 bg-[#0B0D0B] py-20 lg:py-24">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#F26B27]/40 to-transparent" />

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.5 }}
          className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"
        >
          <div>
            <span className="inline-block rounded-full border border-white/15 bg-white/[0.03] px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F26B27]">
              Live Impact Telemetry
            </span>
            <h2 className="mt-3 font-display text-3xl font-bold text-[#F5F5F0] sm:text-4xl">
              Real Impact, Measured in Meals
            </h2>
          </div>
          <p className="max-w-sm text-xs leading-relaxed text-stone-400">
            Every figure below is queried directly from active PostgreSQL/database records. Zero fabricated metrics.
          </p>
        </motion.div>

        {error ? (
          <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.03] p-6 text-sm text-stone-400">
            Impact statistics will populate automatically once the backend API is reachable.
          </div>
        ) : (
          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {cards.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.label}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ duration: 0.45, delay: idx * 0.08 }}
                  className="group relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-6 backdrop-blur-md transition-colors hover:border-[#F26B27]/40"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                      {item.label}
                    </span>
                    <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-black/40">
                      <Icon className={`h-4 w-4 ${item.accent}`} />
                    </div>
                  </div>
                  <p className="mt-4 font-display text-4xl font-bold text-[#F5F5F0]">
                    <AnimatedCounter target={item.value} suffix={item.suffix} />
                  </p>
                  <p className="mt-2 text-xs text-stone-400">{item.sub}</p>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
