import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from "framer-motion";
import {
  ArrowRight,
  Clock,
  HeartHandshake,
  Leaf,
  MapPin,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Users,
  Utensils,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import type { PublicImpactStats } from "@/types";

interface HeroSectionProps {
  stats: PublicImpactStats | null;
}

const LEFT_CARDS = [
  {
    id: "donors",
    title: "Food Donors",
    sub: "Hotels & Events",
    icon: Utensils,
    accent: "text-[#F26B27]",
    posClass: "lg:left-[8%] lg:top-[10%]",
    floatX: [0, 5, 0],
    floatY: [0, -8, 0],
    duration: 6.2,
    pathD: "M 225 108 Q 370 115 475 215",
  },
  {
    id: "meals",
    title: "Fresh Meals",
    sub: "Wholesome & Warm",
    icon: Leaf,
    accent: "text-emerald-400",
    posClass: "lg:left-[2%] lg:top-[33%]",
    floatX: [0, -6, 0],
    floatY: [0, 7, 0],
    duration: 7.0,
    pathD: "M 185 210 Q 330 215 435 270",
  },
  {
    id: "surplus",
    title: "Surplus Food",
    sub: "Zero Kitchen Waste",
    icon: PackageCheck,
    accent: "text-amber-400",
    posClass: "lg:left-[4%] lg:top-[57%]",
    floatX: [0, 6, 0],
    floatY: [0, -6, 0],
    duration: 6.6,
    pathD: "M 205 335 Q 340 340 435 330",
  },
  {
    id: "saved",
    title: "Food Saved",
    sub: "Safety Screened",
    icon: ShieldCheck,
    accent: "text-emerald-400",
    posClass: "lg:left-[12%] lg:top-[79%]",
    floatX: [0, -4, 0],
    floatY: [0, 6, 0],
    duration: 7.4,
    pathD: "M 255 445 Q 385 435 470 390",
  },
];

const RIGHT_CARDS = [
  {
    id: "ngos",
    title: "Nearby NGOs",
    sub: "Verified Charities",
    icon: MapPin,
    accent: "text-[#F26B27]",
    posClass: "lg:right-[8%] lg:top-[10%]",
    floatX: [0, -5, 0],
    floatY: [0, -8, 0],
    duration: 6.4,
    pathD: "M 975 108 Q 830 115 725 215",
  },
  {
    id: "matching",
    title: "Smart Matching",
    sub: "5-Factor AI Score",
    icon: Sparkles,
    accent: "text-amber-400",
    posClass: "lg:right-[2%] lg:top-[33%]",
    floatX: [0, 6, 0],
    floatY: [0, 7, 0],
    duration: 7.2,
    pathD: "M 1015 210 Q 870 215 765 270",
  },
  {
    id: "freshness",
    title: "Freshness Check",
    sub: "Deadline Guard",
    icon: Clock,
    accent: "text-emerald-400",
    posClass: "lg:right-[4%] lg:top-[57%]",
    floatX: [0, -6, 0],
    floatY: [0, -6, 0],
    duration: 6.8,
    pathD: "M 995 335 Q 860 340 765 330",
  },
  {
    id: "people",
    title: "People Fed",
    sub: "Communities Served",
    icon: Users,
    accent: "text-[#F26B27]",
    posClass: "lg:right-[12%] lg:top-[79%]",
    floatX: [0, 4, 0],
    floatY: [0, 6, 0],
    duration: 7.5,
    pathD: "M 945 445 Q 815 435 730 390",
  },
];

const RAIL_SECTIONS = [
  { id: "home", label: "Home" },
  { id: "impact", label: "Impact" },
  { id: "how-it-works", label: "How It Works" },
  { id: "mission", label: "Our Mission" },
];

export const HeroSection: React.FC<HeroSectionProps> = ({ stats }) => {
  const { user } = useAuth();
  const reduceMotion = useReducedMotion();
  const [activeRail, setActiveRail] = useState("home");

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);
  const springX = useSpring(mouseX, { stiffness: 70, damping: 20 });
  const springY = useSpring(mouseY, { stiffness: 70, damping: 20 });

  const bowlX = useTransform(springX, [-0.5, 0.5], [-10, 10]);
  const bowlY = useTransform(springY, [-0.5, 0.5], [-10, 10]);
  const cardsX = useTransform(springX, [-0.5, 0.5], [8, -8]);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setActiveRail(entry.target.id);
          }
        });
      },
      { rootMargin: "-40% 0px -45% 0px" }
    );

    RAIL_SECTIONS.forEach((sec) => {
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, []);

  const handleMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    if (reduceMotion) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    mouseX.set(nx);
    mouseY.set(ny);
  };

  const donorHref = user?.role === "donor" ? "/donate" : "/register?role=donor";
  const ngoHref = user?.role === "ngo" ? "/ngo/dashboard" : "/register?role=ngo";

  const hasRealActivity = Boolean(stats && stats.total_donations_count > 0);

  return (
    <section
      id="home"
      onMouseMove={handleMouseMove}
      className="relative overflow-hidden bg-[#080908] pb-16 pt-28 sm:pt-32 lg:pb-24"
    >
      {/* Subtle architectural dark grid + ambient glowing atmosphere */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(ellipse 75% 65% at 50% 55%, black 30%, transparent 100%)",
        }}
      />
      <div className="pointer-events-none absolute left-1/2 top-[52%] h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#F26B27]/12 blur-[140px]" />
      <div className="pointer-events-none absolute left-1/2 top-[58%] h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1B4332]/25 blur-[110px]" />

      {/* Right-Side Vertical Navigation Rail (Desktop) */}
      <nav
        aria-label="Section indicators"
        className="fixed right-6 top-1/2 z-40 hidden -translate-y-1/2 flex-col items-end gap-3 xl:flex"
      >
        {RAIL_SECTIONS.map((sec) => {
          const active = activeRail === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => document.getElementById(sec.id)?.scrollIntoView({ behavior: "smooth" })}
              className="group flex items-center gap-2.5 text-right focus:outline-none"
            >
              <span
                className={`text-[10px] font-medium tracking-wider transition-colors ${
                  active ? "text-[#F26B27]" : "text-stone-500 group-hover:text-stone-300"
                }`}
              >
                {sec.label}
              </span>
              <span
                className={`block h-[1.5px] transition-all duration-300 ${
                  active
                    ? "w-6 bg-[#F26B27] shadow-[0_0_8px_rgba(242,107,39,0.8)]"
                    : "w-3 bg-white/20 group-hover:w-5 group-hover:bg-white/40"
                }`}
              />
            </button>
          );
        })}
      </nav>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Hero Text Stack (Centered above central bowl, echoing reference screenshot) */}
        <div className="mx-auto max-w-3xl text-center">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.03] px-4 py-1.5 text-[10px] font-semibold uppercase tracking-[0.22em] text-stone-300 backdrop-blur-md"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#F26B27] shadow-[0_0_8px_#F26B27]" />
            Intelligence That Feeds Humanity
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.08 }}
            className="mt-5 font-display text-4xl font-semibold leading-[1.08] tracking-tight text-[#F5F5F0] sm:text-5xl lg:text-6xl"
          >
            Good Food Deserves
            <br />
            <span className="bg-gradient-to-r from-[#F5F5F0] via-[#ffd7be] to-[#F26B27] bg-clip-text text-transparent">
              A Second Chance.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.16 }}
            className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-stone-400 sm:text-base"
          >
            Turning surplus food into meaningful impact. FoodBridge AI connects food donors with
            nearby NGOs through intelligent matching.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.24 }}
            className="mt-7 flex flex-wrap items-center justify-center gap-3.5"
          >
            <Link
              to={donorHref}
              className="group inline-flex items-center gap-2.5 rounded-full bg-gradient-to-r from-[#F26B27] to-[#D95516] px-6 py-3 text-xs font-semibold text-white shadow-[0_0_28px_rgba(242,107,39,0.45)] transition-all hover:scale-[1.03] hover:shadow-[0_0_36px_rgba(242,107,39,0.65)]"
            >
              Donate Surplus Food
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-black/20 transition-transform group-hover:translate-x-0.5">
                <ArrowRight className="h-3 w-3" />
              </span>
            </Link>

            <Link
              to={ngoHref}
              className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-6 py-3 text-xs font-semibold text-[#F5F5F0] backdrop-blur-md transition-all hover:border-emerald-400/50 hover:bg-emerald-950/30"
            >
              <HeartHandshake className="h-4 w-4 text-emerald-400" />
              Find Food for Your NGO
            </Link>
          </motion.div>
        </div>

        {/* Central Orbital Bowl & Floating Glassmorphism Cards */}
        <div className="relative mx-auto mt-8 flex min-h-[340px] max-w-6xl flex-col items-center justify-center lg:mt-4 lg:h-[560px]">
          {/* Animated SVG Connection Arcs + Travelling Glowing Particles (Desktop) */}
          <svg
            viewBox="0 0 1200 560"
            fill="none"
            className="pointer-events-none absolute inset-0 hidden h-full w-full lg:block"
            aria-hidden="true"
          >
            {/* Subtle orbital concentric rings */}
            <circle cx="600" cy="300" r="245" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
            <circle cx="600" cy="300" r="345" stroke="rgba(255,255,255,0.04)" strokeWidth="1" strokeDasharray="4 6" />
            <circle cx="600" cy="300" r="450" stroke="rgba(242,107,39,0.06)" strokeWidth="1" />

            {[...LEFT_CARDS, ...RIGHT_CARDS].map((card, i) => (
              <g key={card.id}>
                <path
                  id={`arc-${card.id}`}
                  d={card.pathD}
                  stroke={i % 2 === 0 ? "rgba(242,107,39,0.28)" : "rgba(74,222,128,0.22)"}
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                />
                {!reduceMotion && (
                  <circle
                    r="3"
                    fill={i % 2 === 0 ? "#F26B27" : "#4ade80"}
                    style={{
                      filter:
                        i % 2 === 0
                          ? "drop-shadow(0 0 6px #F26B27)"
                          : "drop-shadow(0 0 6px #4ade80)",
                    }}
                  >
                    <animateMotion dur={`${3.4 + (i % 4) * 0.6}s`} repeatCount="indefinite" begin={`${i * 0.35}s`}>
                      <mpath href={`#arc-${card.id}`} />
                    </animateMotion>
                  </circle>
                )}
              </g>
            ))}
          </svg>

          {/* Central Oversized Circular Gourmet Food Bowl */}
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            style={reduceMotion ? undefined : { x: bowlX, y: bowlY }}
            className="relative z-10 flex items-center justify-center"
          >
            <div className="relative h-[280px] w-[280px] sm:h-[380px] sm:w-[380px] lg:h-[470px] lg:w-[470px]">
              {/* Soft outer rim glow */}
              <div className="pointer-events-none absolute inset-4 rounded-full bg-gradient-to-tr from-[#F26B27]/20 via-transparent to-emerald-500/15 blur-2xl" />

              <motion.img
                src="/images/hero-bowl.jpg"
                alt="Nutritious freshly prepared surplus gourmet meal bowl"
                whileHover={reduceMotion ? undefined : { scale: 1.03 }}
                transition={{ duration: 0.5 }}
                className="h-full w-full rounded-full object-cover shadow-[0_30px_90px_-15px_rgba(0,0,0,0.95)]"
                style={{
                  WebkitMaskImage: "radial-gradient(circle, black 63%, transparent 98%)",
                  maskImage: "radial-gradient(circle, black 63%, transparent 98%)",
                }}
              />
            </div>
          </motion.div>

          {/* Desktop Orbital Floating Cards */}
          <motion.div
            style={reduceMotion ? undefined : { x: cardsX }}
            className="pointer-events-none absolute inset-0 z-20 hidden lg:block"
          >
            {[...LEFT_CARDS, ...RIGHT_CARDS].map((card, idx) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.id}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={
                    reduceMotion
                      ? { opacity: 1, scale: 1 }
                      : {
                          opacity: 1,
                          scale: 1,
                          x: card.floatX,
                          y: card.floatY,
                        }
                  }
                  transition={{
                    opacity: { duration: 0.5, delay: 0.25 + idx * 0.07 },
                    scale: { duration: 0.5, delay: 0.25 + idx * 0.07 },
                    x: { duration: card.duration, repeat: Infinity, ease: "easeInOut" },
                    y: { duration: card.duration * 1.1, repeat: Infinity, ease: "easeInOut" },
                  }}
                  className={`pointer-events-auto absolute ${card.posClass} flex items-center gap-3 rounded-2xl border border-white/10 bg-[#141614]/80 px-4 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.7)] backdrop-blur-md transition-colors hover:border-[#F26B27]/50`}
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-black/50">
                    <Icon className={`h-4 w-4 ${card.accent}`} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#F5F5F0]">{card.title}</p>
                    <p className="text-[10px] text-stone-400">{card.sub}</p>
                  </div>
                </motion.div>
              );
            })}
          </motion.div>

          {/* Tablet & Mobile Compact Floating Card Grid */}
          <div className="mt-6 grid w-full max-w-xl grid-cols-2 gap-2.5 sm:grid-cols-4 lg:hidden">
            {[...LEFT_CARDS.slice(0, 2), ...RIGHT_CARDS.slice(0, 2)].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.id}
                  className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 backdrop-blur-md"
                >
                  <Icon className={`h-4 w-4 shrink-0 ${card.accent}`} />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#F5F5F0]">{card.title}</p>
                    <p className="truncate text-[10px] text-stone-400">{card.sub}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Live AI Matching Flow Strip & AI Match Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.35 }}
          className="mx-auto mt-8 grid max-w-5xl items-center gap-5 rounded-3xl border border-white/10 bg-[#101210]/90 p-5 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.85)] backdrop-blur-xl lg:grid-cols-12 lg:p-6"
        >
          {/* Pipeline Nodes: FOOD DONOR -> FOODBRIDGE AI -> NGO -> PEOPLE */}
          <div className="lg:col-span-7">
            <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-stone-400">
              Real-Time Redistribution Architecture
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2 sm:flex-nowrap sm:justify-between">
              {[
                { label: "FOOD DONOR", color: "border-white/15 text-[#F5F5F0]" },
                { label: "FOODBRIDGE AI", color: "border-[#F26B27]/60 bg-[#F26B27]/15 text-[#F26B27]" },
                { label: "NGO", color: "border-emerald-500/40 bg-emerald-950/40 text-emerald-300" },
                { label: "PEOPLE", color: "border-white/15 text-[#F5F5F0]" },
              ].map((node, i, arr) => (
                <React.Fragment key={node.label}>
                  <div className={`rounded-xl border px-3 py-2 text-[10px] font-bold tracking-wider ${node.color}`}>
                    {node.label}
                  </div>
                  {i < arr.length - 1 && (
                    <div className="hidden h-px flex-1 bg-gradient-to-r from-[#F26B27]/60 to-emerald-400/60 sm:block" />
                  )}
                </React.Fragment>
              ))}
            </div>
            <p className="mt-3 text-xs text-stone-400">
              {hasRealActivity
                ? `${stats?.successful_matches_count ?? 0} eligible AI matches currently tracked in live database.`
                : "Weighted scoring across food category (25%), quantity (20%), distance (20%), freshness (20%), and pickup feasibility (15%)."}
            </p>
          </div>

          {/* Live Match Card (strictly real database telemetry, zero hardcoded numbers) */}
          <div className="rounded-2xl border border-[#F26B27]/30 bg-black/50 p-4 lg:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-emerald-400">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    stats?.featured_match ? "animate-pulse bg-emerald-400" : "bg-stone-500"
                  }`}
                />
                {stats?.featured_match ? "LIVE AI MATCH FOUND" : "LIVE MATCH FEED"}
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-stone-300">
                {stats?.featured_match ? stats.featured_match.match_label : hasRealActivity ? "Live Network Active" : "Awaiting First Listing"}
              </span>
            </div>

            {stats?.featured_match ? (
              <div className="mt-3 grid grid-cols-2 gap-y-2 text-xs">
                <div>
                  <p className="text-[10px] text-stone-500">Food Category</p>
                  <p className="font-semibold text-[#F5F5F0]">{stats.featured_match.food_category}</p>
                </div>
                <div>
                  <p className="text-[10px] text-stone-500">Distance</p>
                  <p className="font-semibold text-[#F5F5F0]">{stats.featured_match.distance_km.toFixed(1)} KM</p>
                </div>
                <div>
                  <p className="text-[10px] text-stone-500">Available</p>
                  <p className="font-semibold text-[#F5F5F0]">{stats.featured_match.quantity_kg.toFixed(1)} KG</p>
                </div>
                <div>
                  <p className="text-[10px] text-stone-500">Match Compatibility</p>
                  <p className="font-bold text-[#F26B27]">{stats.featured_match.overall_score.toFixed(1)}%</p>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-stone-400">
                No active eligible matches in the database yet. Register as a Food Donor or NGO to publish live surplus and requirements and stream real-time scores here.
              </p>
            )}
          </div>
        </motion.div>
      </div>
    </section>
  );
};
