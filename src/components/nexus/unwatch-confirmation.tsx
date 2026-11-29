import { Zap } from "lucide-react";

import type { PendingUnwatch } from "@/components/nexus/types";
import { useDialogBehavior } from "@/lib/use-motion";

export function UnwatchConfirmation({
  pending,
  onCancel,
  onConfirm,
}: {
  pending: PendingUnwatch;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useDialogBehavior(onCancel);
  const { item, episode, laterEpisodes, cleared } = pending;
  const checkpointLabel = episode > 0 ? `${item.title}, episode ${episode}` : item.title;
  const parts = [
    ...(laterEpisodes.length ? ["the episodes after it"] : []),
    ...(cleared.length ? [`your progress on ${cleared.length} later title${cleared.length === 1 ? "" : "s"}`] : []),
  ];
  const rows = [
    ...(laterEpisodes.length ? [{ key: `${item.id}:later`, title: item.title, detail: episodeRange(laterEpisodes) }] : []),
    ...cleared.map(({ item: title, units }) => ({
      key: title.id,
      title: title.title,
      detail: title.kind === "series" && units > 0 ? `${units} watched episode${units === 1 ? "" : "s"}` : "",
    })),
  ];

  return (
    <div className="confirmation-shell">
      <button className="confirmation-backdrop" onClick={onCancel} aria-label="Cancel removing watched status" />
      <section ref={dialogRef} className="confirmation-dialog" role="alertdialog" aria-modal="true" aria-labelledby="unwatch-title" aria-describedby="unwatch-description" tabIndex={-1}>
        <div className="confirmation-icon"><Zap size={22} /></div>
        <p className="eyebrow">TIMELINE SAFEGUARD</p>
        <h2 id="unwatch-title">Remove later progress too?</h2>
        <p id="unwatch-description">
          {pending.serverAsked && "Progress was added on another device. "}
          Un-watching <strong>{checkpointLabel}</strong> also removes {parts.join(" and ")}:
        </p>
        <ul className="confirmation-list" aria-label="Also removed">
          {rows.map((row) => <li key={row.key}><strong>{row.title}</strong>{row.detail && <span>{row.detail}</span>}</li>)}
        </ul>
        {cleared.length > 0 && <p className="confirmation-note">Those titles need {item.title} watched first.</p>}
        <div className="confirmation-actions">
          <button className="secondary-action" onClick={onCancel}>Keep watched</button>
          <button className="danger-action" onClick={onConfirm}>Yes, remove all</button>
        </div>
      </section>
    </div>
  );
}

/** "episode 4", "episodes 4–9", or "episodes 2, 5" when they are not consecutive. */
function episodeRange(episodes: number[]) {
  if (episodes.length === 1) return `episode ${episodes[0]}`;
  const consecutive = episodes.every((episode, index) => index === 0 || episode === episodes[index - 1] + 1);
  return consecutive ? `episodes ${episodes[0]}–${episodes.at(-1)}` : `episodes ${episodes.join(", ")}`;
}
