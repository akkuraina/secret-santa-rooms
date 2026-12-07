"use client";

import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "ghost" | "gold" | "danger";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-berry text-white shadow-[0_4px_0_var(--color-berry-dark)] hover:bg-berry-dark",
  secondary: "bg-pine text-white shadow-[0_4px_0_var(--color-pine-dark)] hover:bg-pine-dark",
  gold: "bg-gold text-cocoa shadow-[0_4px_0_#a87a14] hover:brightness-105",
  ghost: "bg-paper text-cocoa ring-2 ring-cocoa/10 hover:ring-cocoa/25",
  danger: "bg-paper text-berry ring-2 ring-berry/30 hover:bg-berry-soft",
};

export function Button({
  variant = "primary",
  size = "lg",
  busy,
  className = "",
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "lg" | "md" | "sm"; busy?: boolean }) {
  const sizes = { lg: "min-h-14 px-6 text-lg", md: "min-h-12 px-5 text-base", sm: "min-h-10 px-3 text-sm" };
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition active:translate-y-[3px] active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0 ${VARIANTS[variant]} ${sizes[size]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block h-5 w-5 animate-spin rounded-full border-[3px] border-current border-t-transparent ${className}`}
    />
  );
}

export function Card({ children, className = "", tone = "paper" }: { children: ReactNode; className?: string; tone?: "paper" | "pine" | "berry" | "gold" }) {
  const tones = {
    paper: "bg-paper",
    pine: "bg-pine-soft",
    berry: "bg-berry-soft",
    gold: "bg-gold-soft",
  };
  return (
    <section className={`rounded-3xl p-5 shadow-[0_6px_24px_-8px_rgb(61_43_34/0.25)] ring-1 ring-cocoa/5 ${tones[tone]} ${className}`}>
      {children}
    </section>
  );
}

export function Label({ children, htmlFor, hint }: { children: ReactNode; htmlFor: string; hint?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block font-medium">
      {children}
      {hint && <span className="ml-1 text-sm font-normal text-cocoa-soft">{hint}</span>}
    </label>
  );
}

const fieldCls =
  "w-full rounded-2xl border-2 border-cocoa/10 bg-white px-4 text-lg text-cocoa placeholder:text-cocoa-soft/60 focus:border-gold focus:outline-none";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`min-h-14 ${fieldCls} ${props.className ?? ""}`} />;
}

export function Textarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`py-3 ${fieldCls} ${props.className ?? ""}`} />;
}

export function ErrorNote({ children }: { children: ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 rounded-2xl bg-berry-soft px-4 py-3 text-berry-dark">
      <span aria-hidden>🧯 </span>
      {children}
    </p>
  );
}

export function Hand({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`font-hand ${className}`}>{children}</span>;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for older mobile browsers
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export function CopyButton({
  getText,
  label,
  copiedLabel = "Copied! ✨",
  variant = "ghost",
  size = "md",
  className = "",
}: {
  getText: () => string;
  label: ReactNode;
  copiedLabel?: string;
  variant?: Variant;
  size?: "lg" | "md" | "sm";
  className?: string;
}) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={async () => {
        const ok = await copyText(getText());
        setState(ok ? "copied" : "failed");
        setTimeout(() => setState("idle"), 2200);
      }}
    >
      {state === "copied" ? copiedLabel : state === "failed" ? "Couldn't copy 😕" : label}
    </Button>
  );
}

export function plural(n: number, one: string, many: string) {
  return n === 1 ? one : many;
}
