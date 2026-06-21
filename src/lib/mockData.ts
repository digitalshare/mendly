// Extended Mendly mock data. Keyed by user id.
// Adds: records, visits, notifications, chat quick-actions.

export type Exercise = {
  id: string;
  name: string;
  sets: number;
  reps: number;
  load?: string;
  progressionCap?: string;
};

export type RegimenItem = {
  id: string;
  name: string;
  cadence: string;
  target: string;
  doneToday?: boolean;
};

export type SessionRecord = {
  id: string;
  date: string;
  dayLabel: string;
  pain: number;
  fatigue: number;
  notes: string;
  completed: number;
  total: number;
};

export type AdaptedExercise = {
  id: string;
  name: string;
  sets: number;
  reps: number;
  load?: string;
  becauseIRemembered: string;
  withinPlan: true;
};

export type CompanionScript = {
  greeting: string;
  recall: string;
  openers: string[];
  questions: string[];
  suggestions: string[];
};

export type ExtractedSummary = {
  diagnosis: string;
  keyDates: { label: string; value: string }[];
  restrictions: string[];
  medications: string[];
  flaggedNumbers: { label: string; value: string }[];
  proposedPlan?: ProposedPlan;
};

export type ProposedPlan = {
  injury: string;
  phase: string;
  weekOf: { current: number; total: number };
  exercises: { name: string; sets: number; reps: number; load?: string }[];
  restrictions: string[];
  thingsToWatch: string[];
};

export type MedicalRecord = {
  id: string;
  fileName: string;
  fileType: "pdf" | "image";
  thumbnailUrl?: string;
  uploadedAt: string; // ISO
  status: "ready" | "processing";
  summary: ExtractedSummary;
};

export type VisitSummary = {
  whatTheDoctorSaid: string[];
  planChanges: string[];
  followUps: { label: string; value: string }[];
  thingsToWatch: string[];
};

export type DoctorVisit = {
  id: string;
  date: string;
  inputType: "recording" | "transcript";
  durationSec?: number;
  fileName?: string;
  status: "ready" | "processing";
  summary: VisitSummary;
  pointer: string; // single-line takeaway
};

export type Notification = {
  id: string;
  kind: "reminder" | "visit-pointer" | "plan-update" | "suggestion";
  title: string;
  body: string;
  timestamp: string; // ISO
  read: boolean;
  chatContext: string; // line Mendly should open with when this notif is tapped
};

export type RegimenAnchor = {
  injury: string;
  phase: string;
  recoveryWeek: number;
  totalWeeks: number;
  activeExercises: RegimenItem[];
  restrictions: string[];
  thingsToWatch: string[];
  adherencePct: number;
  lastUpdatedBy: string;     // human-readable: "your post-op report" / "your visit notes"
  lastUpdatedAt: string;     // ISO
};

export type Preferences = {
  emailEnabled: boolean;
  reminderFrequency: "daily" | "thrice-weekly" | "off";
};

export type PatientData = {
  patient: {
    id: string;
    name: string;
    injury: string;
    recoveryWeek: number;
    totalWeeks: number;
    streak: number;
  };
  regimen: RegimenAnchor;
  history: SessionRecord[];
  derived: {
    painTrend: { day: string; pain: number }[];
    sensitivities: string[];
  };
  todaysSession: {
    title: string;
    estMinutes: number;
    exercises: AdaptedExercise[];
  };
  companionScript: CompanionScript;
  records: MedicalRecord[];
  visits: DoctorVisit[];
  notifications: Notification[];
  preferences: Preferences;
};

const sam: PatientData = {
  patient: {
    id: "sam",
    name: "Sam",
    injury: "ACL repair",
    recoveryWeek: 6,
    totalWeeks: 12,
    streak: 5,
  },
  regimen: {
    injury: "ACL repair",
    phase: "Strength & control",
    recoveryWeek: 6,
    totalWeeks: 12,
    activeExercises: [
      { id: "quad-sets",  name: "Quad sets",  cadence: "daily",      target: "3 × 12", doneToday: true },
      { id: "heel-slides",name: "Heel slides",cadence: "daily",      target: "3 × 10", doneToday: true },
      { id: "mini-squats",name: "Mini squats",cadence: "3× / week",  target: "3 × 10 · ≤ 70°", doneToday: false },
      { id: "step-ups",   name: "Step-ups",   cadence: "3× / week",  target: "3 × 10", doneToday: false },
    ],
    restrictions: [
      "No running until Week 12",
      "Squat depth ≤ 70° (updated)",
      "Avoid pivoting on planted foot",
    ],
    thingsToWatch: [
      "Swelling that doesn't ease overnight",
      "Sharp pain above 7/10",
      "Any sense of the knee giving way",
    ],
    adherencePct: 82,
    lastUpdatedBy: "your visit with Dr. Okafor",
    lastUpdatedAt: "2026-06-19T15:00:00Z",
  },
  history: [
    { id: "s-6", date: "2026-06-15", dayLabel: "Mon", pain: 5, fatigue: 4, notes: "Stiff start",   completed: 4, total: 4 },
    { id: "s-5", date: "2026-06-16", dayLabel: "Tue", pain: 4, fatigue: 3, notes: "Felt strong",   completed: 4, total: 4 },
    { id: "s-4", date: "2026-06-17", dayLabel: "Wed", pain: 5, fatigue: 4, notes: "Lunges sore",   completed: 3, total: 4 },
    { id: "s-3", date: "2026-06-18", dayLabel: "Thu", pain: 4, fatigue: 3, notes: "Easier today",  completed: 4, total: 4 },
    { id: "s-2", date: "2026-06-19", dayLabel: "Fri", pain: 5, fatigue: 4, notes: "Walk earlier",  completed: 4, total: 4 },
    { id: "s-1", date: "2026-06-20", dayLabel: "Yesterday", pain: 6, fatigue: 5, notes: "Stiff mornings", completed: 3, total: 4 },
  ],
  derived: {
    painTrend: [
      { day: "Mon", pain: 5 }, { day: "Tue", pain: 4 }, { day: "Wed", pain: 5 },
      { day: "Thu", pain: 4 }, { day: "Fri", pain: 5 }, { day: "Yest", pain: 6 },
    ],
    sensitivities: ["Lunges tend to spike your knee pain", "Mornings feel stiffer than evenings"],
  },
  todaysSession: {
    title: "Today's session",
    estMinutes: 18,
    exercises: [
      { id: "quad-sets",  name: "Quad sets",  sets: 3, reps: 12, becauseIRemembered: "you said mornings feel stiff — starting gentle", withinPlan: true },
      { id: "heel-slides",name: "Heel slides",sets: 3, reps: 10, becauseIRemembered: "warming up the joint before load", withinPlan: true },
      { id: "mini-squats",name: "Mini squats",sets: 2, reps: 10, load: "≤ 70°", becauseIRemembered: "easing depth — knee was a 6 yesterday", withinPlan: true },
      { id: "step-ups",   name: "Step-ups",   sets: 2, reps: 8,                 becauseIRemembered: "swapped lunges out — they've spiked your pain twice this week", withinPlan: true },
    ],
  },
  companionScript: {
    greeting: "Morning, Sam.",
    recall: "Your knee was a 6 yesterday and mornings felt stiff — so I've eased today's session.",
    openers: [
      "Hey Sam — how's the knee feeling this morning?",
      "I'm Mendly. Want to talk through anything before we start?",
    ],
    questions: [
      "On a scale of 0–10, where's the pain right now?",
      "Did you sleep okay? That usually shapes how today goes.",
    ],
    suggestions: [
      "Your knee's been sore three days running — want me to swap lunges for step-ups today?",
      "You're on a 5-day streak. Nice work.",
      "If today feels rough, we can do a shorter session — just say the word.",
    ],
  },
  records: [
    {
      id: "r-op-report",
      fileName: "ACL-op-report-Mar-2026.pdf",
      fileType: "pdf",
      uploadedAt: "2026-05-08T09:14:00Z",
      status: "ready",
      summary: {
        diagnosis: "Anterior cruciate ligament repair (left knee)",
        keyDates: [
          { label: "Surgery", value: "Mar 14, 2026" },
          { label: "Suture removal", value: "Mar 28, 2026" },
          { label: "Phase II start", value: "May 9, 2026" },
        ],
        restrictions: [
          "No running until Week 12",
          "No deep squats past 90°",
          "Avoid pivoting on planted foot",
        ],
        medications: ["Ibuprofen 400mg PRN", "Paracetamol 500mg PRN"],
        flaggedNumbers: [
          { label: "Knee flexion goal (Wk 6)", value: "120°" },
          { label: "Quad strength deficit", value: "≤ 20% vs. uninvolved" },
        ],
        proposedPlan: {
          injury: "ACL repair (left knee)",
          phase: "Strength & control",
          weekOf: { current: 6, total: 12 },
          exercises: [
            { name: "Quad sets",   sets: 3, reps: 12 },
            { name: "Heel slides", sets: 3, reps: 10 },
            { name: "Mini squats", sets: 3, reps: 10, load: "≤ 60°" },
            { name: "Step-ups",    sets: 3, reps: 10 },
          ],
          restrictions: ["No running until Week 12", "No deep squats past 90°"],
          thingsToWatch: ["Swelling overnight", "Sharp pain > 7/10", "Knee giving way"],
        },
      },
    },
  ],
  visits: [
    {
      id: "v-okafor",
      date: "2026-06-19T14:30:00Z",
      inputType: "recording",
      durationSec: 412,
      status: "ready",
      pointer: "Doctor said: ease off stairs for 2 weeks · book follow-up Aug 3",
      summary: {
        whatTheDoctorSaid: [
          "Recovery is on track — knee flexion at 118° (target was 120°).",
          "Quad activation looks stronger than last visit.",
          "Some lingering swelling after longer walks — normal at this stage.",
        ],
        planChanges: [
          "Increase squat depth limit from ≤ 60° to ≤ 70°.",
          "Pause walking lunges for 2 weeks; substitute step-ups.",
          "Begin light stationary cycling, 10 minutes per day.",
        ],
        followUps: [
          { label: "Next appointment", value: "Aug 3, 2026" },
          { label: "Imaging review",  value: "Jul 20, 2026" },
        ],
        thingsToWatch: [
          "Sudden swelling that doesn't settle overnight",
          "Catching or locking sensations",
        ],
      },
    },
  ],
  notifications: [
    {
      id: "n-stairs",
      kind: "visit-pointer",
      title: "Reminder from Dr. Okafor",
      body: "Ease off stairs for 2 weeks. Use the lift where you can.",
      timestamp: "2026-06-20T08:02:00Z",
      read: false,
      chatContext: "Just a reminder — Dr. Okafor asked you to ease off stairs for 2 weeks. How have they felt today?",
    },
    {
      id: "n-followup",
      kind: "reminder",
      title: "Follow-up coming up",
      body: "Book your Aug 3 follow-up with Dr. Okafor.",
      timestamp: "2026-06-20T07:30:00Z",
      read: false,
      chatContext: "Heads-up — your follow-up with Dr. Okafor is on Aug 3. Want me to draft a question list?",
    },
    {
      id: "n-plan-delta",
      kind: "plan-update",
      title: "Plan updated",
      body: "Squat depth limit changed to ≤ 70° based on your last visit.",
      timestamp: "2026-06-19T15:05:00Z",
      read: true,
      chatContext: "I updated your squat depth limit to ≤ 70° from your visit notes. Want me to walk you through what changed?",
    },
    {
      id: "n-streak",
      kind: "suggestion",
      title: "5-day streak",
      body: "Nice work — that's the longest streak this phase.",
      timestamp: "2026-06-20T06:45:00Z",
      read: true,
      chatContext: "Five days running. Want me to ease today, or push a touch?",
    },
  ],
  preferences: {
    emailEnabled: true,
    reminderFrequency: "daily",
  },
};

const users: Record<string, PatientData> = { sam };

export function getPatientData(userId: string): PatientData {
  return users[userId] ?? sam;
}

// Mock extraction generators — used when a brand-new upload/visit is processed.
export function mockRecordSummary(file: File): ExtractedSummary {
  return {
    diagnosis: file.name.toLowerCase().includes("acl")
      ? "Anterior cruciate ligament repair (left knee)"
      : "Post-operative orthopedic follow-up",
    keyDates: [
      { label: "Document date", value: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) },
      { label: "Next milestone", value: "Phase II strength (Week 6)" },
    ],
    restrictions: [
      "No running until cleared",
      "No deep squats past 90°",
    ],
    medications: ["Ibuprofen 400mg PRN"],
    flaggedNumbers: [
      { label: "Knee flexion goal", value: "120°" },
      { label: "Quad strength deficit", value: "≤ 20%" },
    ],
    proposedPlan: {
      injury: "ACL repair (left knee)",
      phase: "Strength & control",
      weekOf: { current: 6, total: 12 },
      exercises: [
        { name: "Quad sets",   sets: 3, reps: 12 },
        { name: "Heel slides", sets: 3, reps: 10 },
        { name: "Mini squats", sets: 3, reps: 10, load: "≤ 70°" },
        { name: "Step-ups",    sets: 3, reps: 10 },
      ],
      restrictions: ["No running until Week 12", "Squat depth ≤ 70°"],
      thingsToWatch: ["Swelling overnight", "Pain > 7/10", "Knee giving way"],
    },
  };
}

export function mockVisitSummary(): { summary: VisitSummary; pointer: string } {
  return {
    pointer: "Doctor said: keep current load · cycling cleared for 10 min/day · review imaging Jul 20",
    summary: {
      whatTheDoctorSaid: [
        "Recovery progress is on track for Week 6.",
        "Cleared for gentle stationary cycling, 10 minutes daily.",
        "Continue with current strength regimen.",
      ],
      planChanges: ["Add: stationary cycling × 10 min, daily."],
      followUps: [
        { label: "Imaging review", value: "Jul 20, 2026" },
        { label: "Next visit",    value: "Aug 3, 2026" },
      ],
      thingsToWatch: ["Knee pain during cycling that doesn't ease after stopping"],
    },
  };
}
