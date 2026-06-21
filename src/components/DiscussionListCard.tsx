import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Check, Plus, Trash2, ClipboardList } from "lucide-react";
import {
  addDiscussionItem,
  deleteDiscussionItem,
  getDiscussionItems,
  toggleDiscussionItem,
  type DiscussionItem,
} from "@/lib/visitloop.functions";

type Props = {
  appointmentId: string;
  label?: string;
  scheduledFor?: string | null;
  /** Optional initial items so the card can render immediately without a fetch round-trip. */
  initialItems?: DiscussionItem[];
};

export function DiscussionListCard({ appointmentId, label, scheduledFor, initialItems }: Props) {
  const [items, setItems] = useState<DiscussionItem[]>(initialItems ?? []);
  const [apptLabel, setApptLabel] = useState<string | null>(label ?? null);
  const [apptWhen, setApptWhen] = useState<string | null>(scheduledFor ?? null);
  const [newLabel, setNewLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const fetchItems = useServerFn(getDiscussionItems);
  const addItem = useServerFn(addDiscussionItem);
  const toggle = useServerFn(toggleDiscussionItem);
  const remove = useServerFn(deleteDiscussionItem);

  async function refresh() {
    try {
      const res = await fetchItems({ data: { appointmentId } });
      setItems(res.items);
      if (res.appointment) {
        setApptLabel((res.appointment as any).label ?? null);
        setApptWhen((res.appointment as any).scheduled_for ?? null);
      }
    } catch (e) {
      console.warn("[discussion] fetch failed:", (e as Error).message);
    }
  }

  useEffect(() => {
    // Always reconcile with server on mount so reload / reopen shows persisted state.
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appointmentId]);

  async function onAdd() {
    const text = newLabel.trim();
    if (!text || busy) return;
    setBusy(true);
    try {
      await addItem({ data: { appointmentId, label: text } });
      setNewLabel("");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  async function onToggle(item: DiscussionItem) {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, checked: !i.checked } : i)));
    try {
      await toggle({ data: { id: item.id, checked: !item.checked } });
    } catch (e) {
      console.warn("[discussion] toggle failed:", (e as Error).message);
      refresh();
    }
  }

  async function onDelete(item: DiscussionItem) {
    setItems((prev) => prev.filter((i) => i.id !== item.id));
    try {
      await remove({ data: { id: item.id } });
    } catch (e) {
      console.warn("[discussion] delete failed:", (e as Error).message);
      refresh();
    }
  }

  return (
    <div className="w-full max-w-[520px] space-y-3 rounded-3xl bg-card p-5 ring-1 ring-border/60 shadow-[var(--shadow-soft)]">
      <header className="flex items-start gap-3">
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-clay/15 ring-1 ring-clay/30">
          <ClipboardList className="h-4 w-4 text-clay" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-clay">For your next visit</p>
          <p className="font-companion text-lg text-pine truncate">{apptLabel ?? "Upcoming visit"}</p>
          {apptWhen && (
            <p className="text-xs text-pine/55">
              {new Date(apptWhen).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
            </p>
          )}
        </div>
      </header>

      <ul className="space-y-2">
        {items.length === 0 && (
          <li className="rounded-2xl bg-paper px-3 py-2 text-xs text-pine/55 ring-1 ring-border/60">
            Nothing on the list yet. Add something below.
          </li>
        )}
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-start gap-2 rounded-2xl bg-paper px-3 py-2.5 ring-1 ring-border/60"
          >
            <button
              type="button"
              onClick={() => onToggle(item)}
              aria-label={item.checked ? "Uncheck" : "Check"}
              className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${
                item.checked ? "border-moss bg-moss text-white" : "border-border bg-card text-transparent"
              }`}
            >
              <Check className="h-3 w-3" />
            </button>
            <div className="min-w-0 flex-1">
              <p className={`text-sm leading-snug text-pine ${item.checked ? "line-through opacity-60" : ""}`}>
                {item.label}
              </p>
              {item.why && (
                <p className="mt-0.5 text-[11px] leading-snug text-pine/55">{item.why}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDelete(item)}
              aria-label="Remove"
              className="text-pine/40 hover:text-clay"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </li>
        ))}
      </ul>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onAdd();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          placeholder="Add your own question…"
          className="h-10 flex-1 rounded-full bg-paper px-3 text-sm text-pine ring-1 ring-border focus:outline-none focus:ring-clay"
        />
        <button
          type="submit"
          aria-label="Add"
          disabled={busy || !newLabel.trim()}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-pine text-oat disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
