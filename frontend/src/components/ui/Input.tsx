import React from "react";
import { cn } from "@/lib/utils";

interface FieldProps {
  label?: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

export const FormField: React.FC<FieldProps> = ({ label, error, hint, children }) => (
  <div className="space-y-1.5">
    {label && (
      <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
        {label}
      </label>
    )}
    {children}
    {hint && !error && <p className="text-xs text-stone-500">{hint}</p>}
    {error && <p className="text-xs font-medium text-red-400">{error}</p>}
  </div>
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        "h-10 w-full rounded-xl border border-white/15 bg-[#080908]/90 px-3.5 text-sm text-[#F5F5F0] placeholder:text-stone-500 focus:border-[#F26B27] focus:outline-none focus:ring-2 focus:ring-[#F26B27]/20 disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Input.displayName = "Input";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, children, ...props }, ref) => (
    <select
      ref={ref}
      className={cn(
        "h-10 w-full rounded-xl border border-white/15 bg-[#080908]/90 px-3.5 text-sm text-[#F5F5F0] focus:border-[#F26B27] focus:outline-none focus:ring-2 focus:ring-[#F26B27]/20 disabled:opacity-50",
        className
      )}
      {...props}
    >
      {children}
    </select>
  )
);
Select.displayName = "Select";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "w-full rounded-xl border border-white/15 bg-[#080908]/90 px-3.5 py-2.5 text-sm text-[#F5F5F0] placeholder:text-stone-500 focus:border-[#F26B27] focus:outline-none focus:ring-2 focus:ring-[#F26B27]/20 disabled:opacity-50",
        className
      )}
      {...props}
    />
  )
);
Textarea.displayName = "Textarea";
