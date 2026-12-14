"use client";

// The account button in the top menu: who is logged in, which plan they are
// on and how many AI credits are left. Click it for the details, an Upgrade
// button and Log out. Reads my_plan() from Supabase (supabase/credits.sql).
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";
import { planById } from "../../lib/plans";

// Works before and after supabase/credits.sql has run
function readCredits(data) {
  if (!data) return null;
  const plan = planById(data.id);
  const total = data.credits !== undefined ? data.credits : plan ? plan.credits : null;
  const used = data.credits_used ?? data.ai_used ?? 0;
  const left = data.credits_left !== undefined ? data.credits_left : total == null ? null : Math.max(total - used, 0);
  const period = data.credit_period || plan?.period || "month";
  return { id: data.id, label: data.label || plan?.name || "Free", total, used, left, period, renews: data.renews_at || null, name: data.name };
}

export default function PlanBadge({ user, onLogout, compact = false }) {
  const [plan, setPlan] = useState(null);
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  const load = useCallback(async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !user) return;
    const { data } = await supabase.rpc("my_plan");
    setPlan(readCredits(data) || readCredits({ id: "free" }));
  }, [user]);

  useEffect(() => {
    load();
    // Fresh numbers after an AI design (pages send "pf-credits"), when the tab
    // comes back, and now and then while the page is open
    const again = () => load();
    window.addEventListener("pf-credits", again);
    window.addEventListener("focus", again);
    const t = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    return () => {
      window.removeEventListener("pf-credits", again);
      window.removeEventListener("focus", again);
      clearInterval(t);
    };
  }, [load]);

  useEffect(() => {
    if (!open) return;
    const close = (e) => {
      if (e.type === "keydown" ? e.key === "Escape" : !boxRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!user) return null;
  const name = plan?.name || user.user_metadata?.full_name || user.email?.split("@")[0] || "Account";
  const initial = name.trim().charAt(0).toUpperCase() || "A";
  const unlimited = plan && plan.total == null;
  const low = plan && !unlimited && plan.left <= Math.max(1, Math.round(plan.total * 0.2));
  const share = plan && !unlimited && plan.total ? Math.min(1, plan.used / plan.total) : 0;
  const creditsText = !plan ? "…" : unlimited ? "Unlimited" : `${plan.left} credit${plan.left === 1 ? "" : "s"} left`;

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex min-h-10 items-center gap-2 rounded-full border border-primary/15 bg-white/70 py-1 pl-1 pr-3 text-left transition hover:bg-white cursor-pointer"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white" aria-hidden="true">{initial}</span>
        <span className={`leading-tight ${compact ? "hidden sm:block" : ""}`}>
          <span className="block text-[11px] font-bold uppercase tracking-wide text-primary">{plan?.label || "Free"} plan</span>
          <span className={`block text-xs font-semibold ${low ? "text-error" : "text-ink/70"}`}>{creditsText}</span>
        </span>
      </button>

      {open && (
        <div role="dialog" aria-label="Your plan" className="pf-glass-warm pf-pop-in absolute right-0 top-[calc(100%+10px)] z-50 w-72 rounded-2xl p-4 text-ink">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-white" aria-hidden="true">{initial}</span>
            <div className="min-w-0">
              <p className="truncate font-bold" translate="no">{name}</p>
              <p className="truncate text-xs text-ink/60">{user.email}</p>
            </div>
          </div>
          <div className="mt-4 rounded-xl bg-white/70 p-3">
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-bold">{plan?.label || "Free"} plan</span>
              <span className="text-xs text-ink/60">{unlimited ? "No limit" : plan ? `${plan.used} of ${plan.total} used` : ""}</span>
            </div>
            {!unlimited && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-primary/10" aria-hidden="true">
                <div className={`h-full rounded-full ${low ? "bg-error" : "bg-primary"}`} style={{ width: `${share * 100}%` }} />
              </div>
            )}
            <p className="mt-2 text-xs text-ink/60">
              {unlimited
                ? "Your account has no AI limit."
                : plan?.period === "once"
                  ? "Free credits do not renew. Upgrade for monthly credits, posters and photo enhancement."
                  : plan?.renews
                    ? `Credits renew on ${new Date(plan.renews).toLocaleDateString()}.`
                    : "Credits renew every month."}
            </p>
          </div>
          <div className="mt-3 flex flex-col gap-1.5">
            {plan?.id !== "pro" && plan?.id !== "admin" && (
              <Link href="/pricing" onClick={() => setOpen(false)} className="pf-btn-warm inline-flex min-h-10 items-center justify-center rounded-full px-4 text-sm font-bold">
                {plan?.id === "premium" ? "Get more credits with Pro" : "Upgrade plan"}
              </Link>
            )}
            <Link href="/projects" onClick={() => setOpen(false)} className="inline-flex min-h-10 items-center justify-center rounded-full border border-primary/15 bg-white/60 px-4 text-sm font-semibold hover:bg-white">
              My projects
            </Link>
            <button type="button" onClick={onLogout} className="inline-flex min-h-9 items-center justify-center rounded-full px-4 text-sm font-semibold text-ink/60 hover:text-primary cursor-pointer">
              Log out
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
