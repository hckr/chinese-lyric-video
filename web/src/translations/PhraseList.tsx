import { useEffect, useRef, type ReactNode } from "react";
import { Phrase, Project, phrasesInAppearanceOrder } from "../domain";
import { lyricCount, lyricLimit } from "../lyric-length";

export function PhraseList({
  project,
  query,
  setQuery,
  phrase,
  selectPhrase,
  secondaryAction,
}: {
  project: Project;
  query: string;
  setQuery: (value: string) => void;
  phrase: Phrase | undefined;
  selectPhrase: (p: Phrase, tokenId?: string, occurrenceId?: string) => void;
  secondaryAction?: ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const list = listRef.current;
    const selected = list?.querySelector<HTMLElement>(".phrase.selected");
    if (!list || !selected) return;
    const item = selected.getBoundingClientRect(),
      bounds = list.getBoundingClientRect();
    const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "instant"
      : "smooth";
    if (item.top < bounds.top)
      list.scrollTo({ top: list.scrollTop + item.top - bounds.top, behavior });
    else if (item.bottom > bounds.bottom)
      list.scrollTo({
        top: list.scrollTop + item.bottom - bounds.bottom,
        behavior,
      });
  }, [phrase?.id, query]);
  return (
    <section className="phrases">
      <div className="phrase-list-header">
        <div className="phrase-list-heading">
          <h2>
            Lyrics <small>{project.phrases.length}</small>
          </h2>
          {secondaryAction}
        </div>
        <p className="phrase-list-subtitle muted">(unique lines)</p>
      </div>
      <label>
        Search
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Hanzi or translation"
        />
      </label>
      <div className="phrase-list" ref={listRef}>
        {phrasesInAppearanceOrder(project)
          .filter((p) =>
            `${p.lyricKey} ${p.translation.en} ${p.translation.pl}`
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((p, i) => (
            <button
              className={`phrase ${phrase?.id === p.id ? "selected" : ""}`}
              key={p.id}
              onClick={() => selectPhrase(p)}
            >
              <small>
                {i + 1} ·{" "}
                {project.occurrences.filter((o) => o.phraseId === p.id).length}{" "}
                occurrences · {p.review}
              </small>
              {project.translationWork?.drafts.some(
                (draft) => draft.phraseId === p.id,
              ) && <small> · Draft ready</small>}
              <strong>{p.lyricKey}</strong>
              <span lang="en">
                {p.translation.en || "No English translation"}
              </span>
              <span lang="pl">{p.translation.pl || "Brak tłumaczenia"}</span>
              {lyricCount(p.lyricKey) > lyricLimit && (
                <small className="warning">
                  {lyricCount(p.lyricKey)} / {lyricLimit} lyric characters
                </small>
              )}
            </button>
          ))}
      </div>
    </section>
  );
}
