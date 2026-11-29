import { Check, ChevronDown, ChevronRight, ChevronUp, Clock3, LockKeyhole, Play, SkipForward } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { visibleLock } from "@/components/nexus/helpers";
import { getPrerequisiteChain, type ContentItem } from "@/lib/content";
import { isOutstanding, isSkipped, isWatchedComplete, missingPrerequisite, watchedUnitCount, type ViewingIndex } from "@/lib/engine/state";

export function PrerequisiteChain({
  item,
  viewing,
  now,
  onOpenPrerequisite,
}: {
  item: ContentItem;
  viewing: ViewingIndex;
  now: number;
  onOpenPrerequisite: (item: ContentItem) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<HTMLLIElement>(null);
  const chain = useMemo(() => getPrerequisiteChain(item), [item]);
  const prerequisites = chain.slice(0, -1);
  const next = missingPrerequisite(item, viewing);
  const selectedUnlocked = visibleLock(item, viewing, now) === null;
  // Cleared = watched or skipped: a skipped prerequisite no longer blocks anything.
  const completedPrerequisites = prerequisites.filter((candidate) => !isOutstanding(candidate, viewing)).length;
  const anySkipped = prerequisites.some((candidate) => isSkipped(candidate, viewing));
  const nextIndex = next ? chain.findIndex((candidate) => candidate.id === next.id) : -1;
  const previewStart = nextIndex >= 0 ? nextIndex : Math.max(0, chain.length - 3);
  const previewRows = chain.slice(previewStart, previewStart + 3);
  const visibleRows = expanded ? chain : previewRows;
  const canExpand = previewRows.length !== chain.length;
  const focusId = chain[previewStart]?.id;
  const listId = `viewing-path-${item.id}`;

  useEffect(() => {
    if (!expanded) return;
    const frame = window.requestAnimationFrame(() => {
      const container = scrollRef.current;
      const anchor = focusRef.current;
      if (!container || !anchor) return;
      const offset = anchor.getBoundingClientRect().top - container.getBoundingClientRect().top;
      container.scrollTop += offset - 8;
    });
    return () => window.cancelAnimationFrame(frame);
  }, [expanded, item.id]);

  if (!prerequisites.length) {
    return (
      <section className="viewing-path compact complete" aria-label="Viewing path">
        <Check size={18} />
        <div><strong>No prerequisites</strong><p>No prerequisite viewing is required for this title.</p></div>
      </section>
    );
  }

  return (
    <section className={`viewing-path ${next ? "locked" : "complete"}`} aria-labelledby={`${listId}-title`}>
      <header className="viewing-path-header">
        <div>
          <span>VIEWING PATH</span>
          <strong id={`${listId}-title`}>{next ? "Prerequisites remaining" : "Prerequisites complete"}</strong>
          <p>{next ? `Start with ${next.title}.` : anySkipped ? "Everything required for this title is watched or skipped." : "Everything required for this title has been watched."}</p>
        </div>
        <span>{completedPrerequisites}/{prerequisites.length}</span>
      </header>

      <div ref={scrollRef} className={`viewing-path-scroll ${expanded ? "expanded" : "collapsed"}`}>
        <ol id={listId} className="viewing-path-list">
          {visibleRows.map((chainItem) => {
            const complete = isWatchedComplete(chainItem, viewing);
            const skippedRow = isSkipped(chainItem, viewing);
            const selected = chainItem.id === item.id;
            const watchNext = chainItem.id === next?.id;
            const scheduled = selected && !next && !selectedUnlocked;
            const tone = complete || (selected && selectedUnlocked && !skippedRow) ? "complete" : skippedRow ? "skipped" : scheduled ? "scheduled" : "pending";
            const watchedEpisodes = chainItem.kind === "series" ? watchedUnitCount(chainItem, viewing) : 0;
            const status = selected
              ? complete ? "Watched" : skippedRow ? "Skipped" : selectedUnlocked ? "Ready to watch" : scheduled ? "Scheduled" : "Locked"
              : complete ? "Watched" : skippedRow ? "Skipped" : watchNext ? "Watch next" : "Still required";
            const rowContent = (
              <>
                <span className="viewing-path-marker">
                  {tone === "complete" ? <Check size={14} /> : tone === "skipped" ? <SkipForward size={13} /> : watchNext ? <Play size={13} /> : scheduled ? <Clock3 size={14} /> : <LockKeyhole size={13} />}
                </span>
                <span className="viewing-path-copy">
                  <strong>{chainItem.title}</strong>
                  <small>{chainItem.kind === "series" ? `${watchedEpisodes}/${chainItem.episodes?.length ?? 0} episodes` : chainItem.kind}{selected ? " · Your selection" : ""}</small>
                </span>
                <span className="viewing-path-status">{status}</span>
                {!selected && <ChevronRight size={15} />}
              </>
            );

            return (
              <li
                key={chainItem.id}
                ref={expanded && chainItem.id === focusId ? focusRef : undefined}
                className={`${tone} ${watchNext ? "watch-next" : ""} ${selected ? "selected" : ""}`}
                aria-current={watchNext ? "step" : undefined}
              >
                {selected ? <div className="viewing-path-row">{rowContent}</div> : (
                  <button type="button" className="viewing-path-row" onClick={() => onOpenPrerequisite(chainItem)} aria-label={`${status}: open ${chainItem.title}`}>
                    {rowContent}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      </div>

      {canExpand && (
        <button
          type="button"
          className="viewing-path-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((current) => !current)}
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          {expanded ? "Collapse path" : `Show full path · ${chain.length} titles`}
        </button>
      )}
    </section>
  );
}
