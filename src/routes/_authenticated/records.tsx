import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, FileText, ImageIcon } from "lucide-react";
import { FileDropzone } from "@/components/FileDropzone";
import { ProcessingAnimation } from "@/components/ProcessingAnimation";
import { ExtractedSummaryCard } from "@/components/ExtractedSummaryCard";
import {
  addNotification,
  addRecord,
  appendChatMessage,
  useStore,
} from "@/lib/store";
import { mockRecordSummary, type MedicalRecord } from "@/lib/mockData";
import { ingestCase, livePlanToProposed } from "@/lib/agent.functions";

export const Route = createFileRoute("/_authenticated/records")({
  head: () => ({ meta: [{ title: "Records — Mendly" }] }),
  component: Records,
});

type Stage = "idle" | "processing" | "ready";

function Records() {
  const [stage, setStage] = useState<Stage>("idle");
  const [pendingRecord, setPendingRecord] = useState<MedicalRecord | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const records = useStore((s) => s.records);
  const navigate = useNavigate();
  const ingest = useServerFn(ingestCase);
  const qc = useQueryClient();

  async function handleFile(file: File) {
    const isImage = file.type.startsWith("image/");
    const record: MedicalRecord = {
      id: `r-${Date.now()}`,
      fileName: file.name,
      fileType: isImage ? "image" : "pdf",
      thumbnailUrl: isImage ? URL.createObjectURL(file) : undefined,
      uploadedAt: new Date().toISOString(),
      status: "processing",
      summary: mockRecordSummary(file),
    };
    setPendingRecord(record);
    setStage("processing");
  }

  function onProcessingDone() {
    if (!pendingRecord) return;
    const ready: MedicalRecord = { ...pendingRecord, status: "ready" };
    addRecord(ready);
    addNotification({
      kind: "plan-update",
      title: "I read your new record",
      body: `Found a proposed plan inside ${ready.fileName}.`,
      chatContext: `I went through ${ready.fileName} — looks like ${ready.summary.diagnosis}. Want me to set up your recovery plan from this?`,
    });
    setPendingRecord(ready);
    setStage("ready");
  }

  async function sendToChat() {
    if (!pendingRecord || submitting) return;
    setSubmitting(true);
    // Build a deterministic plain-text summary from the (mocked) extraction
    // and feed it to the real ingestion agent, so the proposed plan that
    // shows up in chat is backed by a real plan row.
    const s = pendingRecord.summary;
    const extractedText = [
      `Source: ${pendingRecord.fileName}`,
      s.diagnosis ? `Diagnosis: ${s.diagnosis}` : "",
      s.restrictions?.length ? `Restrictions: ${s.restrictions.join("; ")}` : "",
      s.medications?.length ? `Medications: ${s.medications.join("; ")}` : "",
    ].filter(Boolean).join(". ");
    appendChatMessage({ role: "user", text: `Set up my plan from ${pendingRecord.fileName}.` });
    const typingId = appendChatMessage({ role: "mendly", typing: true }).id;
    try {
      const result = await ingest({ data: { text: extractedText } });
      const { replaceChatMessage } = await import("@/lib/store");
      replaceChatMessage(typingId, {
        typing: false,
        text:
          result.assistantMessage ||
          `I went through ${pendingRecord.fileName} — here's the plan I'd track for you. Confirm and I'll keep it.`,
        card: {
          kind: "proposed-plan",
          plan: livePlanToProposed(result.plan),
          recordId: pendingRecord.id,
          status: "open",
        },
      });
      qc.invalidateQueries({ queryKey: ["my-plan"] });
    } catch (e) {
      const { replaceChatMessage } = await import("@/lib/store");
      replaceChatMessage(typingId, {
        typing: false,
        text: `Couldn't read that record into a plan: ${(e as Error).message}`,
      });
    } finally {
      setSubmitting(false);
      navigate({ to: "/chat" });
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-companion text-3xl text-pine">Medical records</h1>
        <p className="mt-1 text-sm text-pine/65">
          Drop in op reports, scans, or notes. I'll read each one and pull out the parts that matter.
        </p>
      </header>

      {stage === "idle" && (
        <FileDropzone
          accept="application/pdf,image/*"
          cameraCapture
          onFile={handleFile}
          helpText="PDF or photo of a report. Up to 20MB."
        />
      )}

      {stage === "processing" && (
        <ProcessingAnimation onDone={onProcessingDone} durationMs={3200} />
      )}

      {stage === "ready" && pendingRecord && (
        <div className="space-y-4">
          <ExtractedSummaryCard summary={pendingRecord.summary} />
          {pendingRecord.summary.proposedPlan && (
            <button
              type="button"
              onClick={sendToChat}
              className="group flex w-full items-center justify-between rounded-full bg-pine px-5 py-3 text-sm font-medium text-oat shadow-[var(--shadow-soft)] active:scale-[0.98]"
            >
              <span>Set up my plan from this</span>
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => { setStage("idle"); setPendingRecord(null); }}
            className="block w-full rounded-full border border-border bg-card px-5 py-3 text-sm font-medium text-pine"
          >
            Upload another
          </button>
        </div>
      )}

      <section>
        <h2 className="font-companion text-xl text-pine">What I've already read</h2>
        <ul className="mt-3 space-y-2">
          {records.map((r) => (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl bg-card p-3 ring-1 ring-border/60">
              {r.thumbnailUrl ? (
                <img src={r.thumbnailUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-cover" />
              ) : (
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-oat">
                  {r.fileType === "image" ? (
                    <ImageIcon className="h-5 w-5 text-pine/55" />
                  ) : (
                    <FileText className="h-5 w-5 text-pine/55" />
                  )}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-pine">{r.fileName}</p>
                <p className="text-xs text-pine/55">
                  {new Date(r.uploadedAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}
                </p>
              </div>
              <span className="rounded-full bg-moss/15 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-pine/70 ring-1 ring-moss/30">
                Read
              </span>
            </li>
          ))}
          {records.length === 0 && (
            <li className="rounded-2xl bg-card p-4 text-sm text-pine/55 ring-1 ring-border/60">
              Nothing here yet — your first upload will show up.
            </li>
          )}
        </ul>
      </section>

      <p className="pt-2 text-center text-xs text-pine/45">
        <Link to="/chat" className="underline underline-offset-4 hover:text-pine">Back to chat with Mendly</Link>
      </p>
    </div>
  );
}
