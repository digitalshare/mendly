import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Mail } from "lucide-react";
import { RecoveryThread } from "@/components/RecoveryThread";

export const Route = createFileRoute("/email-preview")({
  head: () => ({ meta: [{ title: "Email preview — Mendly" }] }),
  component: EmailPreview,
});

function EmailPreview() {
  return (
    <div className="min-h-screen bg-pine/90 px-5 py-10">
      <div className="mx-auto max-w-md">
        <Link to="/today" className="mb-4 inline-flex items-center gap-2 text-sm text-oat/80 hover:text-oat">
          ← Back to Mendly
        </Link>

        <p className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-oat/60">
          <Mail className="h-3 w-3" />
          What lands in Sam's inbox
        </p>

        <div className="overflow-hidden rounded-3xl bg-paper shadow-[var(--shadow-lift)]">
          {/* Email header */}
          <div className="border-b border-border/60 bg-card px-6 py-4">
            <div className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-xl bg-pine text-oat">
                <span className="font-companion text-sm">M</span>
              </span>
              <span className="font-companion text-base text-pine">Mendly</span>
            </div>
            <div className="mt-3 space-y-0.5 text-xs text-pine/60">
              <p><span className="font-medium text-pine/80">From</span> · hi@mendly.app</p>
              <p><span className="font-medium text-pine/80">To</span> · sam@mendly.app</p>
              <p><span className="font-medium text-pine/80">Subject</span> · A pointer from your visit with Dr. Okafor</p>
            </div>
          </div>

          {/* Body */}
          <div className="space-y-5 px-6 py-7">
            <h1 className="font-companion text-3xl leading-tight text-pine">
              Morning, Sam.
            </h1>
            <p className="font-companion text-lg leading-snug text-pine/85">
              From your visit yesterday, Dr. Okafor flagged one thing worth holding in mind today.
            </p>

            <div className="rounded-2xl bg-clay/10 p-4 ring-1 ring-clay/30">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-clay">Doctor said</p>
              <p className="font-companion mt-1 text-lg leading-snug text-pine">
                Ease off stairs for 2 weeks · book follow-up Aug 3
              </p>
            </div>

            <div className="rounded-2xl bg-card p-4 ring-1 ring-border/60">
              <p className="text-[11px] uppercase tracking-wider text-pine/55">Your recovery thread</p>
              <RecoveryThread
                variant="hero"
                className="mt-1 h-20 w-full"
                beads={[
                  { t: 0.0, state: "past" },
                  { t: 0.2, state: "past" },
                  { t: 0.4, state: "past" },
                  { t: 0.6, state: "past" },
                  { t: 0.75, state: "today" },
                  { t: 0.9, state: "future" },
                  { t: 1.0, state: "future" },
                ]}
              />
              <p className="mt-2 text-sm text-pine/70">
                You're 5 days into a streak. Today's session is already eased to match how the knee felt yesterday.
              </p>
            </div>

            <Link
              to="/chat"
              search={{ context: "n-stairs" }}
              className="group inline-flex w-full items-center justify-between rounded-full bg-pine px-5 py-3 text-sm font-medium text-oat shadow-[var(--shadow-soft)]"
            >
              <span>Open in Mendly</span>
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </Link>

            <p className="text-xs leading-relaxed text-pine/55">
              You're getting this because email reminders are on. You can change that in
              <Link to="/settings" className="ml-1 underline underline-offset-4 hover:text-pine">Settings</Link>.
            </p>
          </div>

          <div className="bg-oat px-6 py-4 text-center text-[11px] text-pine/45">
            Mendly · A recovery companion that remembers
          </div>
        </div>
      </div>
    </div>
  );
}
