import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { motion } from "framer-motion";
import { ArrowRight, HeartHandshake, Notebook, Sparkles } from "lucide-react";
import { RecoveryThread } from "@/components/RecoveryThread";
import { useSession } from "@/hooks/useSession";
import { useReducedMotion } from "@/hooks/useReducedMotion";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mendly — Rehab that remembers" },
      {
        name: "description",
        content:
          "A warm recovery companion that remembers your clinician-approved plan and adapts every session to how you actually feel.",
      },
      { property: "og:title", content: "Mendly — Rehab that remembers" },
      {
        property: "og:description",
        content:
          "A warm recovery companion that remembers your clinician-approved plan and adapts every session to how you actually feel.",
      },
    ],
  }),
  component: Landing,
});

function Landing() {
  const { session, ready } = useSession();
  const navigate = useNavigate();
  const reduced = useReducedMotion();

  useEffect(() => {
    if (ready && session) navigate({ to: "/today", replace: true });
  }, [ready, session, navigate]);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-2xl bg-pine text-oat shadow-[var(--shadow-soft)]">
            <span className="font-companion text-base">M</span>
          </span>
          <span className="font-companion text-lg text-pine">Mendly</span>
        </div>
        <Link
          to="/auth"
          className="text-sm font-medium text-pine/70 underline-offset-4 hover:text-pine hover:underline"
        >
          Log in
        </Link>
      </header>

      {/* HERO */}
      <section className="mx-auto max-w-5xl px-5 pt-6 sm:pt-10">
        <div className="grid items-center gap-10 md:grid-cols-[1.1fr_1fr]">
          <div>
            <motion.span
              initial={reduced ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5 }}
              className="inline-flex items-center gap-1.5 rounded-full bg-clay/10 px-3 py-1 text-xs font-medium text-pine ring-1 ring-clay/30"
            >
              <Sparkles className="h-3 w-3 text-clay" aria-hidden />
              A memory-first rehab companion
            </motion.span>
            <motion.h1
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.05 }}
              className="font-companion mt-4 text-5xl leading-[1.05] text-pine sm:text-6xl md:text-7xl"
            >
              Rehab that remembers.
            </motion.h1>
            <motion.p
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.15 }}
              className="mt-5 max-w-md text-lg leading-relaxed text-pine/70"
            >
              A warm companion that remembers your clinician's plan and your
              history — and visibly recalls it to shape today's session around
              how you actually feel.
            </motion.p>
            <motion.div
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.25 }}
              className="mt-7 flex flex-wrap items-center gap-3"
            >
              <Link
                to="/auth"
                className="group inline-flex h-12 items-center gap-2 rounded-full bg-pine px-6 text-sm font-medium text-oat shadow-[var(--shadow-soft)] transition active:scale-[0.97]"
              >
                Start recovering
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
              </Link>
              <Link
                to="/auth"
                className="inline-flex h-12 items-center rounded-full border border-border bg-card px-6 text-sm font-medium text-pine transition active:scale-[0.97]"
              >
                Log in
              </Link>
            </motion.div>
          </div>

          <div className="relative">
            <div className="rounded-[2rem] bg-card p-5 shadow-[var(--shadow-lift)] ring-1 ring-border/60 sm:p-6">
              <p className="text-xs uppercase tracking-wider text-pine/50">Your recovery thread</p>
              <RecoveryThread
                variant="hero"
                className="mt-2 h-44 w-full"
                beads={[
                  { t: 0.0, state: "past" },
                  { t: 0.18, state: "past" },
                  { t: 0.34, state: "past" },
                  { t: 0.5, state: "past" },
                  { t: 0.62, state: "past" },
                  { t: 0.74, state: "today", label: "Today" },
                  { t: 0.88, state: "future" },
                  { t: 1.0, state: "future" },
                ]}
              />
              <div className="mt-3 grid grid-cols-3 gap-2 text-[11px] text-pine/55">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-pine" /> past
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-clay" /> today
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full border border-dashed border-moss" /> ahead
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* THREE VALUE BEATS */}
      <section className="mx-auto mt-20 max-w-5xl px-5 sm:mt-28">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            {
              icon: Notebook,
              title: "Remembers your plan and history",
              body: "Every restriction, every session, every flare-up — held in mind so you don't have to.",
            },
            {
              icon: Sparkles,
              title: "Adapts each day, safely",
              body: "Today's session shifts to how you actually feel, always within your clinician's limits.",
            },
            {
              icon: HeartHandshake,
              title: "A companion that checks in",
              body: "Warm openers, gentle nudges, a steady presence. Not another dashboard.",
            },
          ].map((beat, i) => (
            <motion.article
              key={beat.title}
              initial={reduced ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-60px" }}
              transition={{ duration: 0.5, delay: i * 0.08 }}
              className="rounded-3xl bg-card p-6 ring-1 ring-border/60 shadow-[var(--shadow-soft)]"
            >
              <beat.icon className="h-6 w-6 text-clay" aria-hidden />
              <h3 className="font-companion mt-3 text-xl text-pine">{beat.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-pine/70">{beat.body}</p>
            </motion.article>
          ))}
        </div>
      </section>

      {/* CTA BAND */}
      <section className="mx-auto my-24 max-w-3xl px-5">
        <div className="rounded-[2rem] bg-pine px-6 py-10 text-center text-oat shadow-[var(--shadow-lift)] sm:px-12 sm:py-14">
          <h2 className="font-companion text-3xl leading-tight sm:text-4xl">
            Start a recovery that remembers you back.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-oat/75">
            One short check-in. One adapted session. A thread you build day by day.
          </p>
          <Link
            to="/auth"
            className="mt-7 inline-flex h-12 items-center gap-2 rounded-full bg-clay px-6 text-sm font-medium text-white shadow-[var(--shadow-soft)] transition active:scale-[0.97]"
          >
            Start recovering
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>

      <footer className="mx-auto max-w-5xl px-5 pb-10 text-xs text-pine/45">
        Mendly · A patient-first recovery companion
      </footer>
    </div>
  );
}
