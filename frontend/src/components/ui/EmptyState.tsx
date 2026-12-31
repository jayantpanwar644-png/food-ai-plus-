import React from "react";
import { cn } from "@/lib/utils";

export const Skeleton: React.FC<{ className?: string }> = ({ className }) => (
  <div className={cn("animate-pulse rounded-xl bg-white/[0.06]", className)} />
);

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-white/[0.02] px-6 py-12 text-center">
    <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-[#F26B27]/15 text-[#F26B27]">
      {icon}
    </div>
    <h3 className="font-display text-lg font-semibold text-[#F5F5F0]">{title}</h3>
    <p className="mt-1 max-w-md text-sm text-stone-400">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
