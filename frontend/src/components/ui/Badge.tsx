import React from "react";
import { cn } from "@/lib/utils";

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "success" | "warning" | "danger" | "neutral" | "accent";
}

export const Badge: React.FC<BadgeProps> = ({ className, variant = "default", children, ...props }) => {
  const styles: Record<NonNullable<BadgeProps["variant"]>, string> = {
    default: "bg-emerald-950/60 text-emerald-300 border-emerald-500/30",
    success: "bg-emerald-950/70 text-emerald-300 border-emerald-500/40",
    warning: "bg-amber-950/60 text-amber-300 border-amber-500/35",
    danger: "bg-red-950/70 text-red-300 border-red-500/40",
    neutral: "bg-white/[0.05] text-stone-300 border-white/15",
    accent: "bg-[#F26B27]/15 text-[#ff8b4d] border-[#F26B27]/35",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
};
