import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FileText, Mic } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { ProcessingAnimation } from "@/components/ProcessingAnimation";
import { VoiceRecorder } from "@/components/VoiceRecorder";
import {
  addNotification,
  addVisit,
  appendChatMessage,
  useStore,
} from "@/lib/store";
import { mockVisitSummary, type DoctorVisit, type VisitSummary } from "@/lib/mockData";
import { ingestCase } from "@/lib/agent.functions";

export const Route = createFileRoute("/_authenticated/visits")({
  head: () => ({ meta: [{ title: "Doctor visits — Mendly" }] }),
  component: Visits,
});

type Tab = "record" | "upload";
type Stage = "idle" | "processing" | "ready";

function Visits() {
  const [tab, setTab] = useState<Tab>("record");
  const [stage, setStage] = useState<Stage>("idle");
  const [pending, setPending] = useState<DoctorVisit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const visits = useStore((s) => s.visits);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const ingest = useServerFn(ingestCase);

  function startProcessing(seed: Partial<DoctorVisit>) {
    const { summary, pointer } = mockVisitSummary();
    const visit: DoctorVisit = {
      id: `v-${Date.now()}`,
      date: new Date().toISOString(),
      inputType: seed.inputType ?? "transcript",
      durationSec: seed.durationSec,
      fileName: seed.fileName,
      status: "processing",
      summary,
      pointer,
      ...seed,
    } as DoctorVisit;
    setPending(visit);
    setStage("processing");
  }

  // Real transcript upload: read text and run the ingestion agent against it.
  async function handleTranscriptFile(file: File) {
    setError(null);
    if (!file.name.toLowerCase().endsWith(".txt")) {
      // Non-.txt (e.g. PDF) — fall back to the mocked summary path for now.
      startProcessing({ inputType: "transcript", fileName: file.name });
      return;
    }
    const text = await file.text();
    if (text.trim().length < 20) {
      setError("That transcript looks too short to extract anything useful.");
      return;
    }
    startProcessing({ inputType: "transcript", fileName: file.name });
    try {
      const result = await ingest({ data: { text, isVisit: true } });
      const summary: VisitSummary = planToVisitSummary(result.plan);
      const pointer = summaryPointer(result.plan);
      const visit: DoctorVisit = {
        id: `v-${result.planId}`,
        date: new Date().toISOString(),
        inputType: "transcript",
        fileName: file.name,
        status: "ready",
        summary,
        pointer,
      };
      setPending(visit);
      setStage("ready");
      addVisit(visit);
      addNotification({
        kind: "visit-pointer",
        title: "Pointer from your visit",
        body: pointer,
        chatContext: `From your latest visit: ${pointer}. Ask me to build a plan from it.`,
      });
      // Refresh plan-side caches in case the user lands on /my-recovery next.
      await qc.invalidateQueries({ queryKey: ["my-plan"] });
    } catch (e) {
      setError(`Couldn't process that transcript: ${(e as Error).message}`);
      setStage("idle");
      setPending(null);
    }
  }

  function onProcessingDone() {
    if (!pending) return;
    // Only used for the recording path (which keeps the mocked summary).
    const ready: DoctorVisit = { ...pending, status: "ready" };
    addVisit(ready);
    addNotification({
      kind: "visit-pointer",
      title: "Pointer from your visit",
      body: ready.pointer,
      chatContext: `From your latest visit: ${ready.pointer}`,
    });
    setPending(ready);
    setStage("ready");
  }

  function sendToChat() {
    if (!pending) return;
    appendChatMessage({
      role: "mendly",
      text: `Here's what I pulled from your visit. Ask me: "what should I plan?" and I'll draft it.`,
      card: { kind: "visit-pointer", visitId: pending.id },
    });
    navigate({ to: "/chat" });
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-companion text-3xl text-pine">Log a doctor visit</h1>
        <p className="mt-1 text-sm text-pine/65">
          Record it now, or upload a transcript. I'll pull out the key points and update what I'm tracking.
        </p>
      </header>

      {stage === "idle" && (
        <>
          <div role="tablist" className="flex gap-2 rounded-full bg-card p-1 ring-1 ring-border/60">
            <TabButton active={tab === "record"} onClick={() => setTab("record")} icon={<Mic className="h-4 w-4" />}>
              Record
            </TabButton>
            <TabButton active={tab === "upload"} onClick={() => setTab("upload")} icon={<FileText className="h-4 w-4" />}>
              Upload transcript
            </TabButton>
          </div>

          {tab === "record" && (
            <VoiceRecorder
              onComplete={(_blob, durationSec) =>
                startProcessing({ inputType: "recording", durationSec })
              }
            />
          )}

          {tab === "upload" && (
            <FileDropzone
              accept=".txt,.pdf,text/plain,application/pdf"
              helpText="A transcript (.txt) — I'll pull the doctor's instructions out."
              onFile={(file) => handleTranscriptFile(file)}
            />
          )}

          {error && (
            <p className="rounded-2xl bg-clay/10 px-4 py-2 text-sm text-clay ring-1 ring-clay/30">{error}</p>
          )}
        </>
      )}

      {stage === "processing" && (
        <ProcessingAnimation
          onDone={onProcessingDone}
          durationMs={3200}
          stages={[
            "Listening through the visit…",
            "Picking out what the doctor said…",
            "Spotting anything that changes your plan…",
          ]}
        />
      )}

      {stage === "ready" && pending && (
        <div className="space-y-4">
          <PointerBanner pointer={pending.pointer} />
          <VisitSummaryCard visit={pending} />
          <button
            type="button"
            onClick={sendToChat}
            className="group flex w-full items-center justify-between rounded-full bg-pine px-5 py-3 text-sm font-medium text-oat shadow-[var(--shadow-soft)] active:scale-[0.98]"
          >
            <span>Talk it through with Mendly</span>
            <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </button>
          <button
            type="button"
            onClick={() => { setStage("idle"); setPending(null); }}
            className="block w-full rounded-full border border-border bg-card px-5 py-3 text-sm font-medium text-pine"
          >
            Log another visit
          </button>
        </div>
      )}

      <section>
        <h2 className="font-companion text-xl text-pine">Visit history</h2>
        <ul className="mt-3 space-y-2">
          {visits.map((v) => (
            <li key={v.id} className="rounded-2xl bg-card p-4 ring-1 ring-border/60">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-pine">
                  {new Date(v.date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </p>
                <span className="text-[10px] uppercase tracking-wider text-pine/55">
                  {v.inputType === "recording" ? "Recorded" : "Transcript"}
                </span>
              </div>
              <p className="mt-1.5 text-sm text-pine/75">{v.pointer}</p>
            </li>
          ))}
          {visits.length === 0 && (
            <li className="rounded-2xl bg-card p-4 text-sm text-pine/55 ring-1 ring-border/60">
              Nothing here yet.
            </li>
          )}
        </ul>
      </section>
    </div>
  );
}

function TabButton({ active, onClick, children, icon }: { active: boolean; onClick: () => void; children: React.ReactNode; icon: React.ReactNode }) {
  return (
    <button
      role="tab"
      aria-selected={active}
      type="button"
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition ${
        active ? "bg-pine text-oat" : "text-pine/70"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function PointerBanner({ pointer }: { pointer: string }) {
  return (
    <div className="rounded-3xl bg-clay/10 p-4 ring-1 ring-clay/30">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-clay">Doctor said</p>
      <p className="font-companion mt-1 text-lg leading-snug text-pine">{pointer}</p>
    </div>
  );
}

function VisitSummaryCard({ visit }: { visit: DoctorVisit }) {
  const s = visit.summary;
  return (
    <div className="space-y-4 rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
      <Block title="What was said">
        <ul className="space-y-1.5">
          {s.whatTheDoctorSaid.map((line) => (
            <li key={line} className="flex items-start gap-2 text-sm text-pine">
              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-clay" />{line}
            </li>
          ))}
        </ul>
      </Block>
      {s.planChanges.length > 0 && (
        <Block title="Plan changes">
          <ul className="space-y-1.5">
            {s.planChanges.map((line) => (
              <li key={line} className="flex items-start gap-2 text-sm text-pine">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-moss" />{line}
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Block title="Follow-ups">
        <ul className="space-y-1">
          {s.followUps.map((f) => (
            <li key={f.label} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="text-pine/65">{f.label}</span>
              <span className="font-medium text-pine">{f.value}</span>
            </li>
          ))}
        </ul>
      </Block>
      <Block title="Things to watch">
        <ul className="space-y-1.5">
          {s.thingsToWatch.map((w) => (
            <li key={w} className="text-xs text-pine/70">· {w}</li>
          ))}
        </ul>
      </Block>
    </div>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-pine/55">{title}</p>
      {children}
    </section>
  );
}


// Convert an ingested plan into the existing VisitSummary display shape so the
// same cards keep working for real transcripts.
function planToVisitSummary(plan: {
  title: string;
  restrictions: Array<{ text: string; until?: string | null }>;
  medications: Array<{ name: string; dose?: string; schedule?: string }>;
  exercises: Array<{ name: string; schedule?: string; notes?: string }>;
}): VisitSummary {
  return {
    whatTheDoctorSaid: [
      `Diagnosis / focus: ${plan.title}.`,
      ...plan.restrictions.map((r) => `Restriction: ${r.text}.`),
    ].slice(0, 6),
    planChanges: [
      ...plan.exercises.map(
        (e) => `${e.name}${e.schedule ? ` — ${e.schedule}` : ""}${e.notes ? ` (${e.notes})` : ""}`,
      ),
      ...plan.medications.map(
        (m) => `${m.name}${m.dose ? ` ${m.dose}` : ""}${m.schedule ? ` · ${m.schedule}` : ""}`,
      ),
    ].slice(0, 8),
    followUps: [],
    thingsToWatch: plan.restrictions.map((r) => r.text).slice(0, 4),
  };
}

function summaryPointer(plan: {
  title: string;
  exercises: Array<{ name: string }>;
  medications: Array<{ name: string }>;
}): string {
  const ex = plan.exercises[0]?.name;
  const med = plan.medications[0]?.name;
  const bits = [`Doctor said: ${plan.title}`];
  if (ex) bits.push(`focus on ${ex}`);
  if (med) bits.push(`${med}`);
  return bits.join(" · ");
}
