const Anthropic = require("@anthropic-ai/sdk");
const { google } = require("googleapis");
const nodemailer = require("nodemailer");

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

function today() {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "America/New_York",
  });
}

function todayISO() {
  const now = new Date();
  const ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  return ny.toISOString().split("T")[0];
}

// ─── Google OAuth2 client ────────────────────────────────────────────────────
function getOAuthClient() {
  const client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    "urn:ietf:wg:oauth:2.0:oob"
  );
  client.setCredentials({
    refresh_token: process.env.GOOGLE_REFRESH_TOKEN,
  });
  return client;
}

// ─── Fetch Google Calendar events ────────────────────────────────────────────
async function fetchCalendarEvents() {
  try {
    const auth = getOAuthClient();
    const calendar = google.calendar({ version: "v3", auth });

    const date = todayISO();
    const timeMin = new Date(`${date}T00:00:00-05:00`).toISOString();
    const timeMax = new Date(`${date}T23:59:59-05:00`).toISOString();

    const res = await calendar.events.list({
      calendarId: "primary",
      timeMin,
      timeMax,
      singleEvents: true,
      orderBy: "startTime",
    });

    const events = (res.data.items || []).map((e) => {
      const start = e.start.dateTime || e.start.date;
      const time = e.start.dateTime
        ? new Date(e.start.dateTime).toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
            timeZone: "America/New_York",
          })
        : "All day";
      return { time, title: e.summary || "Untitled", location: e.location || null };
    });

    return events;
  } catch (err) {
    console.error("Calendar fetch failed:", err.message);
    return [];
  }
}

// ─── Fetch tasks from The List ───────────────────────────────────────────────
async function fetchTasks() {
  try {
    const res = await fetch("https://mbltasks.netlify.app/");
    const html = await res.text();
    // Extract text content from task elements — adjust selector logic as needed
    const matches = html.match(/class="[^"]*task[^"]*"[^>]*>([^<]+)</gi) || [];
    const tasks = matches
      .map((m) => m.replace(/<[^>]+>/g, "").trim())
      .filter((t) => t.length > 2 && t.length < 200);

    // Fallback: grab any <li> content if task class doesn't match
    if (tasks.length === 0) {
      const liMatches = html.match(/<li[^>]*>([^<]{3,150})<\/li>/gi) || [];
      return liMatches.map((m) => m.replace(/<[^>]+>/g, "").trim()).filter(Boolean).slice(0, 10);
    }
    return tasks.slice(0, 10);
  } catch (err) {
    console.error("Task fetch failed:", err.message);
    return [];
  }
}

// ─── Generate content via Claude ─────────────────────────────────────────────
async function generateContent(calEvents, tasks) {
  const calStr = calEvents.length
    ? calEvents.map((e) => `${e.time} — ${e.title}${e.location ? " @ " + e.location : ""}`).join("\n")
    : "No events today.";

  const taskStr = tasks.length ? tasks.join(", ") : "No tasks found.";

  const msg = await anthropic.messages.create({
    model: "claude-sonnet-4-20250514",
    max_tokens: 1000,
    messages: [
      {
        role: "user",
        content: `You are writing a morning email newsletter for a NYC-based musician, music entrepreneur (runs a vinyl/music community called Sleeves), and tech recruiter. Warm, smart, soulful tone — like a note from a knowledgeable friend, not a productivity app.

Today is ${today()}.
Calendar: ${calStr}
Tasks: ${taskStr}

Return ONLY valid JSON (no preamble, no markdown fences):
{
  "tagline": "short evocative subtitle for today, 8-10 words max",
  "music": {
    "artist": "artist name",
    "album": "album title",
    "year": "release year",
    "genre": "genre",
    "why": "2-3 sentences why this fits today and this person's taste. Lean toward hip-hop, soul, jazz, neo-soul, indie, or interesting left-field picks.",
    "history": "2-3 sentences of genuinely interesting history or context about the album or artist."
  },
  "prompt": "A songwriter journaling prompt. One of: 'Write a song from the perspective of [unexpected narrator]' OR 'Start with this line: [evocative opening lyric]' OR 'Write a song about [very specific concrete concept, not generic]. Max 25 words. Make it surprising and generative."
}`,
      },
    ],
  });

  const raw = msg.content[0].text;
  const match = raw.match(/\{[\s\S]*\}/);
  return JSON.parse(match[0]);
}

// ─── Build HTML email ─────────────────────────────────────────────────────────
function buildEmail(content, calEvents, tasks, dateStr) {
  const calRows = calEvents.length
    ? calEvents
        .map(
          (e) => `
        <tr>
          <td style="padding:8px 0;color:#888;font-size:13px;width:70px;vertical-align:top;">${e.time}</td>
          <td style="padding:8px 0;font-size:14px;color:#1a1a1a;">${e.title}${e.location ? `<br><span style="font-size:12px;color:#aaa;">${e.location}</span>` : ""}</td>
        </tr>`
        )
        .join("")
    : `<tr><td colspan="2" style="font-size:14px;color:#888;padding:8px 0;">Wide open today.</td></tr>`;

  const taskItems = tasks.length
    ? tasks.map((t) => `<li style="margin-bottom:6px;font-size:14px;color:#1a1a1a;">${t}</li>`).join("")
    : `<li style="font-size:14px;color:#888;">No tasks found — check The List directly.</li>`;

  return `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f4f0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:600px;margin:0 auto;background:#fff;">

    <!-- Header -->
    <div style="background:#0d0d0d;padding:36px 40px 28px;">
      <div style="font-size:10px;letter-spacing:3px;text-transform:uppercase;color:#FFE135;margin-bottom:8px;font-weight:500;">Good Morning</div>
      <div style="font-size:26px;font-weight:500;color:#fff;line-height:1.2;">${dateStr}</div>
      <div style="font-size:13px;color:rgba(255,255,255,0.45);margin-top:6px;">${content.tagline}</div>
    </div>

    <!-- Music Section -->
    <div style="padding:32px 40px 28px;border-bottom:1px solid #f0f0f0;">
      <div style="font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#aaa;font-weight:500;margin-bottom:12px;">&#9679; Morning Spin</div>
      <div style="font-size:20px;font-weight:500;color:#1a1a1a;margin-bottom:4px;">${content.music.album}</div>
      <div style="font-size:13px;color:#888;margin-bottom:14px;">${content.music.artist} &middot; ${content.music.year} &middot; ${content.music.genre}</div>
      <div style="font-size:14px;color:#1a1a1a;line-height:1.7;margin-bottom:10px;">${content.music.why}</div>
      <div style="font-size:14px;color:#666;line-height:1.7;">${content.music.history}</div>
    </div>

    <!-- Calendar Section -->
    <div style="padding:28px 40px;border-bottom:1px solid #f0f0f0;">
      <div style="font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#aaa;font-weight:500;margin-bottom:12px;">&#128197; Your Day</div>
      <table style="width:100%;border-collapse:collapse;">
        ${calRows}
      </table>
    </div>

    <!-- Tasks Section -->
    <div style="padding:28px 40px;border-bottom:1px solid #f0f0f0;">
      <div style="font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#aaa;font-weight:500;margin-bottom:12px;">&#9745; The List</div>
      <ul style="margin:0;padding-left:18px;">
        ${taskItems}
      </ul>
    </div>

    <!-- Writing Prompt Section -->
    <div style="padding:28px 40px 36px;">
      <div style="font-size:10px;letter-spacing:2.5px;text-transform:uppercase;color:#aaa;font-weight:500;margin-bottom:12px;">&#9998; Today's Writing Prompt</div>
      <div style="background:#f8f8f6;border-radius:8px;padding:20px 24px;">
        <div style="font-size:17px;color:#1a1a1a;line-height:1.6;font-style:italic;">${content.prompt}</div>
      </div>
    </div>

    <!-- Footer -->
    <div style="background:#f8f8f6;padding:16px 40px;text-align:center;border-top:1px solid #ebebeb;">
      <div style="font-size:11px;color:#bbb;">Your morning briefing &mdash; generated at 6:00 AM ET</div>
    </div>

  </div>
</body>
</html>`;
}

// ─── Send email via Gmail API ─────────────────────────────────────────────────
async function sendEmail(htmlBody, subject) {
  const auth = getOAuthClient();
  const gmail = google.gmail({ version: "v1", auth });

  const toAddress = process.env.TO_EMAIL;
  const fromAddress = process.env.FROM_EMAIL;

  const raw = [
    `From: Morning Briefing <${fromAddress}>`,
    `To: ${toAddress}`,
    `Subject: ${subject}`,
    `MIME-Version: 1.0`,
    `Content-Type: text/html; charset=UTF-8`,
    ``,
    htmlBody,
  ].join("\r\n");

  const encoded = Buffer.from(raw).toString("base64url");

  await gmail.users.messages.send({
    userId: "me",
    requestBody: { raw: encoded },
  });

  console.log(`Email sent to ${toAddress}`);
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`Running morning briefing — ${today()}`);

  const [calEvents, tasks] = await Promise.all([fetchCalendarEvents(), fetchTasks()]);
  console.log(`Calendar: ${calEvents.length} events, Tasks: ${tasks.length} items`);

  const content = await generateContent(calEvents, tasks);
  const dateStr = today();
  const html = buildEmail(content, calEvents, tasks, dateStr);
  const subject = `Good Morning — ${dateStr}`;

  await sendEmail(html, subject);
  console.log("Done.");
}

main().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
