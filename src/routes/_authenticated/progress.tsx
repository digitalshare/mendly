import { createFileRoute } from "@tanstack/react-router";
import { LineChart } from "lucide-react";

export const Route = createFileRoute("/_authenticated/progress")({
  head: () => ({ meta: [{ title: "Progress — Mendly" }] }),
  component: () => (
    <div className="grid min-h-[50vh] place-items-center">
      <div className="max-w-xs text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-clay/15 ring-1 ring-clay/30">
          <LineChart className="h-6 w-6 text-clay" />
        </div>
        <h1 className="font-companion mt-4 text-2xl text-pine">Progress</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-pine/65">
          Pain trending down, load trending up — your milestones and streaks, gathered.
        </p>
      </div>
    </div>
  ),
});
