import React from "react";
import { cn } from "@/lib/utils";

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "accent" | "danger";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading = false, disabled, children, ...props }, ref) => {
    const variants: Record<NonNullable<ButtonProps["variant"]>, string> = {
      primary:
        "bg-gradient-to-r from-[#F26B27] to-[#D95516] text-white shadow-[0_0_24px_rgba(242,107,39,0.35)] hover:shadow-[0_0_32px_rgba(242,107,39,0.55)] hover:brightness-110",
      secondary:
        "bg-[#161916] text-[#F5F5F0] border border-white/15 hover:border-[#F26B27]/50 hover:bg-[#1c201c]",
      outline:
        "border border-white/15 bg-white/[0.03] text-[#F5F5F0] hover:border-white/30 hover:bg-white/[0.08]",
      ghost: "text-stone-400 hover:bg-white/[0.06] hover:text-[#F5F5F0]",
      accent:
        "bg-emerald-600/90 text-white hover:bg-emerald-500 shadow-[0_0_20px_rgba(16,185,129,0.25)]",
      danger: "bg-red-600/90 text-white hover:bg-red-600 shadow-sm",
    };

    const sizes: Record<NonNullable<ButtonProps["size"]>, string> = {
      sm: "h-8 px-3.5 text-xs rounded-full",
      md: "h-10 px-5 text-sm rounded-full",
      lg: "h-11 px-6 text-sm rounded-full",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-[#F26B27]/40 disabled:opacity-55 disabled:pointer-events-none",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
