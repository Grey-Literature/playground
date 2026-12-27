import { useEffect, useRef } from "react";
import type { Lesson } from "@/game/types";

export default function LessonCard({
  lesson,
  lead = "The workstation took the gift. File what you learned.",
  onFile,
}: {
  lesson: Lesson;
  lead?: string;
  onFile: () => void;
}) {
  const fileRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    fileRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onFile();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onFile]);

  return (
    <section className="slip" role="dialog" aria-modal="true" aria-labelledby="card-title">
      <h2 id="card-title" className="vt">INCIDENT CARD</h2>
      <p className="slip-lead">{lead}</p>
      <h3>Avoid</h3>
      <p>{lesson.avoid}</p>
      <h3>Detect</h3>
      <p>{lesson.detect}</p>
      <h3>Remove</h3>
      <p>{lesson.remove}</p>
      <button ref={fileRef} type="button" className="choice" onClick={onFile}>
        File the card
      </button>
    </section>
  );
}
