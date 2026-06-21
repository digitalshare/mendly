import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Bell, BellRing, FileUp, LineChart, LogOut, Mail } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { setPreferences, useStore } from "@/lib/store";
import { signOut } from "@/lib/auth";


export const Route = createFileRoute("/_authenticated/settings")({
  head: () => ({ meta: [{ title: "Settings — Mendly" }] }),
  component: Settings,
});

function Settings() {
  const prefs = useStore((s) => s.preferences);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);



  async function checkReminders() {
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch("/api/public/reminders/check", { method: "POST" });
      const json = await res.json();
      if (json.ok) {
        setResult(`Processed ${json.processed} reminder${json.processed === 1 ? "" : "s"}.`);
        qc.invalidateQueries({ queryKey: ["notifications"] });
      } else {
        setResult(`Error: ${json.error}`);
      }
    } catch (e) {
      setResult(`Error: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    await qc.cancelQueries();
    qc.clear();
    await signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-companion text-3xl text-pine">Settings</h1>
        <p className="mt-1 text-sm text-pine/65">A light touch. More as you need it.</p>
      </header>

      <section className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
        <div className="mb-3 flex items-center gap-2">
          <Bell className="h-4 w-4 text-clay" />
          <h2 className="font-companion text-lg text-pine">Notifications</h2>
        </div>

        <Row
          label="Email reminders"
          help="A short on-brand email when something important changes."
          control={
            <Toggle
              checked={prefs.emailEnabled}
              onChange={(v) => setPreferences({ emailEnabled: v })}
              label="Email reminders"
            />
          }
        />

        <Row
          label="Reminder frequency"
          help="How often I nudge you about your session."
          control={
            <select
              value={prefs.reminderFrequency}
              onChange={(e) =>
                setPreferences({ reminderFrequency: e.target.value as typeof prefs.reminderFrequency })
              }
              className="h-10 rounded-full bg-oat px-4 text-sm text-pine ring-1 ring-border focus:outline-none focus:ring-clay"
            >
              <option value="daily">Daily</option>
              <option value="thrice-weekly">3× a week</option>
              <option value="off">Off</option>
            </select>
          }
        />

        <div className="mt-4 border-t border-border/60 pt-4">
          <button
            type="button"
            onClick={checkReminders}
            disabled={busy}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-pine px-4 text-xs font-medium text-oat disabled:opacity-50"
          >
            <BellRing className="h-3 w-3" />
            {busy ? "Checking…" : "Check reminders now"}
          </button>
          {result && <p className="mt-2 text-xs text-pine/65">{result}</p>}
        </div>

        <p className="mt-3 text-xs text-pine/55">
          <Link to="/email-preview" className="underline underline-offset-4 hover:text-pine">
            Preview a sample email →
          </Link>
        </p>
      </section>

      <section className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
        <h2 className="mb-3 font-companion text-lg text-pine">Tools</h2>
        <div className="grid gap-2">
          <SettingLink to="/records" icon={<FileUp className="h-4 w-4 text-clay" />} label="Medical records" help="What I've already read." />
          <SettingLink to="/progress" icon={<LineChart className="h-4 w-4 text-clay" />} label="Progress" help="Trends, milestones, streaks." />
          <SettingLink to="/email-preview" icon={<Mail className="h-4 w-4 text-clay" />} label="Email preview" help="See what an email looks like." />
        </div>
      </section>




      <section className="rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-2 text-sm text-pine/70 hover:text-pine"
        >
          <LogOut className="h-4 w-4" />
          Sign out
        </button>
      </section>
    </div>
  );
}

function Row({ label, help, control }: { label: string; help: string; control: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-t border-border/60 py-3 first:border-t-0 first:pt-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-pine">{label}</p>
        <p className="text-xs text-pine/55">{help}</p>
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 rounded-full transition ${checked ? "bg-pine" : "bg-border"}`}
    >
      <span
        className={`absolute top-1 grid h-5 w-5 place-items-center rounded-full bg-card transition-all ${
          checked ? "left-6" : "left-1"
        }`}
      />
    </button>
  );
}

function SettingLink({ to, icon, label, help }: { to: string; icon: React.ReactNode; label: string; help: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-2xl bg-oat/60 p-3 ring-1 ring-border/60 transition hover:bg-oat"
    >
      <span className="grid h-9 w-9 place-items-center rounded-xl bg-card ring-1 ring-border">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-pine">{label}</p>
        <p className="text-xs text-pine/55">{help}</p>
      </div>
    </Link>
  );
}
