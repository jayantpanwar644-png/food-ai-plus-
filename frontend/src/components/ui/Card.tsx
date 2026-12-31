import React from "react";
import { cn } from "@/lib/utils";

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => (
  <div
    className={cn(
      "rounded-2xl border border-white/10 bg-[#101210]/90 text-[#F5F5F0] shadow-[0_12px_40px_-15px_rgba(0,0,0,0.85)] backdrop-blur-md transition-colors",
      className
    )}
    {...props}
  >
    {children}
  </div>
);

export const CardHeader: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => (
  <div className={cn("px-6 pt-5 pb-3", className)} {...props}>
    {children}
  </div>
);

export const CardContent: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className, children, ...props }) => (
  <div className={cn("px-6 pb-6", className)} {...props}>
    {children}
  </div>
);
