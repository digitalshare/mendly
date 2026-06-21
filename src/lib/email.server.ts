// Email sender. Uses Resend if RESEND_API_KEY is set; otherwise logs and
// records the attempt as an event so the reminder loop still works end-to-end
// while the user wires up a real provider.

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
};

export type SendEmailResult = {
  sent: boolean;
  provider: "resend" | "log";
  id?: string;
  error?: string;
};

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MENDLY_FROM_EMAIL ?? "Mendly <onboarding@resend.dev>";
  if (!key) {
    console.log(
      `[email:log] to=${input.to} subject=${input.subject}\n${input.html.slice(0, 500)}`,
    );
    return { sent: false, provider: "log" };
  }
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [input.to],
        subject: input.subject,
        html: input.html,
      }),
    });
    const body = await res.json().catch(() => ({}) as any);
    if (!res.ok) {
      console.error("[email:resend] error", res.status, body);
      return {
        sent: false,
        provider: "resend",
        error: `Resend ${res.status}: ${JSON.stringify(body).slice(0, 300)}`,
      };
    }
    return { sent: true, provider: "resend", id: (body as any)?.id };
  } catch (e) {
    return { sent: false, provider: "resend", error: (e as Error).message };
  }
}

export function reminderEmailHtml(opts: {
  label: string;
  details?: string | null;
  kind: string;
  recipientName?: string | null;
}): string {
  const safe = (s: string) =>
    s.replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
    );
  const first = (opts.recipientName ?? "").trim().split(" ")[0];
  const salutation = first ? `Hi ${safe(first)},` : "Hi,";
  return `<!doctype html><html><body style="margin:0;background:#f5f3ef;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;padding:32px">
  <div style="max-width:520px;margin:0 auto;background:#fff;border-radius:16px;padding:32px;border:1px solid #e8e3d8">
    <div style="color:#7c6f5a;font-size:13px;letter-spacing:.08em;text-transform:uppercase;margin-bottom:8px">Mendly · ${safe(opts.kind)}</div>
    <p style="margin:0 0 8px;color:#4a4438">${salutation}</p>
    <h1 style="margin:0 0 12px;font-size:22px;color:#1c1a16;font-weight:600">${safe(opts.label)}</h1>
    ${opts.details ? `<p style="margin:0 0 24px;color:#4a4438;line-height:1.55">${safe(opts.details)}</p>` : ""}
    <a href="#" style="display:inline-block;background:#1c1a16;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:500">Open Mendly</a>
    <p style="margin:24px 0 0;color:#9a907c;font-size:12px">You're getting this because Mendly is helping you recover. Reply STOP to pause reminders.</p>
  </div>
</body></html>`;
}

