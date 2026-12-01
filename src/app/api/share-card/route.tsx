import { ImageResponse } from "next/og";
import { type NextRequest, NextResponse } from "next/server";

import { brandMarkDataUri } from "@/lib/brand-mark";
import { formatDuration } from "@/lib/engine/format";
import { safeTimeZone, wrapped } from "@/lib/engine/wrapped";
import { ACTIVE_MISSION, missionMoment } from "@/lib/missions";
import { getViewingState } from "@/lib/progress-store";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WIDTH = 1200;
const HEIGHT = 630;
const DAY_MS = 86_400_000;
const VARIANTS = ["progress", "wrapped"] as const;
type Variant = (typeof VARIANTS)[number];

const GREEN = "#a8ff60";
const TEXT = "#eef7f0";
const MUTED = "#9fb3a4";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", padding: "18px 22px", border: "2px solid #2a4231", borderRadius: 18, background: "#0d1510", minWidth: 230 }}>
      <div style={{ display: "flex", fontSize: 22, color: MUTED }}>{label}</div>
      <div style={{ display: "flex", fontSize: 40, color: TEXT, marginTop: 6 }}>{value}</div>
    </div>
  );
}

/**
 * The share card (package 3.5): a 1200×630 PNG of the signed-in viewer's road to the mission.
 * `variant=progress` (the default) or `wrapped`; `name=1` adds the username (left out otherwise);
 * `tz` is the viewer's time zone for the wrapped streak (UTC when missing or unknown).
 */
export async function GET(request: NextRequest) {
  const session = await getSession(request);
  if (!session) return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  const params = request.nextUrl.searchParams;
  const variant = (params.get("variant") ?? "progress") as Variant;
  if (!VARIANTS.includes(variant)) return NextResponse.json({ error: "Unknown card." }, { status: 400 });
  const showName = params.get("name") === "1";

  let card: Awaited<ReturnType<typeof loadCard>>;
  try {
    card = await loadCard(session.user.id, params.get("tz"));
  } catch (error) {
    console.error("GET /api/share-card failed", error);
    return NextResponse.json({ error: "The card could not be made." }, { status: 500 });
  }
  const { mission, data, daysLeft } = card;
  const headline = data.readinessComplete ? `Ready for ${mission.shortTitle}` : `${data.readinessPercent}% ready for ${mission.shortTitle}`;
  const stats =
    variant === "progress"
      ? [
          { label: "Hours watched", value: formatDuration(data.totals.seconds) },
          { label: daysLeft > 0 ? "Days left" : mission.shortTitle, value: daysLeft > 0 ? String(daysLeft) : "Is here" },
          { label: "Titles watched", value: String(data.totals.titles) },
        ]
      : [
          { label: "Hours watched", value: formatDuration(data.totals.seconds) },
          { label: "Titles · episodes", value: `${data.totals.titles} · ${data.totals.episodes}` },
          { label: "Longest streak", value: `${data.longestStreak} day${data.longestStreak === 1 ? "" : "s"}` },
          { label: "Achievements", value: `${data.earned.length} earned` },
        ];

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          background: "linear-gradient(135deg, #0b1a10 0%, #070b08 55%, #10240f 100%)",
          color: TEXT,
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={brandMarkDataUri()} width={72} height={72} alt="" />
            <div style={{ display: "flex", flexDirection: "column", marginLeft: 18 }}>
              <div style={{ display: "flex", fontSize: 30, letterSpacing: 6, color: TEXT }}>DOOM FLIX</div>
              <div style={{ display: "flex", fontSize: 18, letterSpacing: 4, color: MUTED }}>{variant === "wrapped" ? "DOOMSDAY WRAPPED" : "WATCH PROTOCOL"}</div>
            </div>
          </div>
          {showName && <div style={{ display: "flex", fontSize: 26, color: MUTED }}>{session.user.username}</div>}
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: 84, color: GREEN, letterSpacing: -2 }}>{headline}</div>
          <div style={{ display: "flex", marginTop: 18, width: 1072, height: 14, borderRadius: 7, background: "#1d3324" }}>
            <div style={{ display: "flex", width: Math.round((1072 * data.readinessPercent) / 100), height: 14, borderRadius: 7, background: GREEN }} />
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          {stats.map((stat) => <Stat key={stat.label} label={stat.label} value={stat.value} />)}
        </div>
      </div>
    ),
    { width: WIDTH, height: HEIGHT, headers: { "Cache-Control": "private, no-store" } },
  );
}

/** What the card shows: the viewer's Wrapped numbers and the days left, read now. */
async function loadCard(userId: string, timeZone: string | null) {
  const now = Date.now();
  const mission = ACTIVE_MISSION;
  const state = await getViewingState(userId);
  return {
    mission,
    data: wrapped(mission, state, now, safeTimeZone(timeZone)),
    daysLeft: Math.max(0, Math.ceil((missionMoment(mission) - now) / DAY_MS)),
  };
}
