// Conversational chat backed by Nebius (Qwen3-235B) with HydraDB-backed
// per-user memory. Each turn:
//   1) query HydraDB for memory chunks relevant to the user's prompt
//   2) call Nebius with system + retrieved context + the user prompt
//   3) persist both the user message and the assistant reply into HydraDB

import { ingestMemory, queryMemories } from "./hydra.server";

const NEBIUS_URL = "https://api.studio.nebius.com/v1/chat/completions";
const MODEL = "Qwen/Qwen3-235B-A22B-Instruct-2507";

const SYSTEM_PROMPT = `You are Mendly, a warm, plain-spoken recovery companion.
Speak like a careful friend, not a clinician. Keep replies short (1-3 sentences).
You will be given relevant memory snippets retrieved from prior conversations
with this user. Use them to stay consistent; don't invent facts that aren't
in the user's history or current message.`;

export type ChatTurn = { role: "user" | "assistant"; content: string };

export async function chatWithMemory(opts: {
  userId: string;
  prompt: string;
}): Promise<{ reply: string; usedMemories: number }> {
  const apiKey = process.env.NEBIUS_API_KEY;
  if (!apiKey) throw new Error("NEBIUS_API_KEY missing");

  // 1. Retrieve relevant memory from HydraDB
  const memories = await queryMemories({
    userId: opts.userId,
    query: opts.prompt,
  });

  const memoryBlock = memories.length
    ? `Relevant memory from prior conversations:\n${memories
        .map((m, i) => `(${i + 1}) ${m.text}`)
        .join("\n")}`
    : "No prior memory retrieved for this turn.";

  // 2. Call Nebius
  const messages = [
    { role: "system", content: SYSTEM_PROMPT },
    { role: "system", content: memoryBlock },
    { role: "user", content: opts.prompt },
  ];

  const res = await fetch(NEBIUS_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      temperature: 0.5,
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Nebius ${res.status}: ${text.slice(0, 500)}`);
  }
  const completion = JSON.parse(text);
  const reply: string =
    completion?.choices?.[0]?.message?.content?.trim() ?? "";
  if (!reply) throw new Error("Nebius returned empty reply");

  // 3. Persist both sides into HydraDB so the next turn can retrieve them
  const ts = Date.now();
  await Promise.all([
    ingestMemory({
      userId: opts.userId,
      id: `u-${ts}`,
      text: `User said: ${opts.prompt}`,
      infer: true,
    }),
    ingestMemory({
      userId: opts.userId,
      id: `a-${ts}`,
      text: `Mendly replied: ${reply}`,
      infer: false,
    }),
  ]);

  return { reply, usedMemories: memories.length };
}
