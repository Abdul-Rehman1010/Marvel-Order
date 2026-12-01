"use client";

import { useEffect, type CSSProperties } from "react";

import { AchievementIcon, achievementColor } from "@/components/nexus/stats-panel";
import type { Achievement } from "@/lib/engine/achievements";
import { useDialogBehavior } from "@/lib/use-motion";

/** How long the moment stays before it closes by itself. */
export const MOMENT_MS = 6000;

/**
 * The achievement moment (package 3.4): when an action earns an achievement, this short
 * full-screen moment takes the place of the milestone toast. It closes by itself after a few
 * seconds, or with Continue, Escape or a press anywhere. Under reduced motion it does not animate.
 */
export function AchievementMoment({ earned, onClose }: { earned: Achievement[]; onClose: () => void }) {
  const dialogRef = useDialogBehavior(onClose);
  useEffect(() => {
    const timer = window.setTimeout(onClose, MOMENT_MS);
    return () => window.clearTimeout(timer);
  }, [onClose]);

  const single = earned.length === 1 ? earned[0] : null;
  const eyebrow = single ? (single.kind === "stone" ? "INFINITY STONE EARNED" : "ACHIEVEMENT EARNED") : `${earned.length} ACHIEVEMENTS EARNED`;
  return (
    <div className="achievement-moment">
      <button className="moment-backdrop" onClick={onClose} aria-label="Close" tabIndex={-1} />
      <section ref={dialogRef} className="moment-card" role="dialog" aria-modal="true" aria-labelledby="moment-title" aria-describedby="moment-detail" tabIndex={-1}>
        <ul className="moment-badges" aria-hidden="true">
          {earned.map((entry) => (
            <li key={entry.id} style={{ "--badge": achievementColor(entry) } as CSSProperties}><AchievementIcon achievement={entry} size={single ? 40 : 28} /></li>
          ))}
        </ul>
        <p className="eyebrow">{eyebrow}</p>
        <h2 id="moment-title">{earned.map((entry) => entry.title).join(" · ")}</h2>
        <p id="moment-detail">{single ? `${single.detail}.` : earned.map((entry) => entry.detail).join(" · ")}</p>
        <button type="button" className="primary-action" data-autofocus onClick={onClose}>Continue</button>
      </section>
    </div>
  );
}
