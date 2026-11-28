"use client";

/** The microphone next to an input. Press, speak, and it stops by itself when you finish. */
export function VoiceButton({
  state,
  onClick,
  className = "",
}: {
  state: "idle" | "listening" | "thinking";
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={state === "thinking"}
      aria-pressed={state === "listening"}
      aria-label={state === "listening" ? "Stop listening" : "Speak"}
      title={state === "listening" ? "Listening. Press to stop" : "Speak instead of typing"}
      className={`grid shrink-0 place-items-center border border-ink hover:bg-fog active:translate-y-px disabled:border-line disabled:text-mute aria-pressed:bg-accent ${className}`}
    >
      {state === "thinking" ? (
        <span className="size-2 rounded-full bg-ink motion-safe:animate-ping" />
      ) : (
        <svg viewBox="0 0 16 16" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
          <rect x="5.75" y="1.75" width="4.5" height="8" rx="2.25" fill={state === "listening" ? "currentColor" : "none"} />
          <path d="M3 8a5 5 0 0 0 10 0M8 13v2" strokeLinecap="square" />
        </svg>
      )}
    </button>
  );
}
