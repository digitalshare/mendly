import { useEffect, useState } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  greeting: string;
  recall: string;
  delayMs?: number;
};

/**
 * Word-by-word typewriter reveal in the companion's serif voice.
 * Greeting appears first, then the recall sentence streams in.
 */
export function CompanionGreeting({ greeting, recall, delayMs = 300 }: Props) {
  const reduced = useReducedMotion();
  const words = recall.split(" ");
  const [shown, setShown] = useState(reduced ? words.length : 0);

  useEffect(() => {
    if (reduced) {
      setShown(words.length);
      return;
    }
    setShown(0);
    const start = window.setTimeout(() => {
      let i = 0;
      const interval = window.setInterval(() => {
        i++;
        setShown(i);
        if (i >= words.length) window.clearInterval(interval);
      }, 90);
    }, delayMs);
    return () => window.clearTimeout(start);
  }, [recall, delayMs, reduced, words.length]);

  return (
    <div className="space-y-3">
      <h1 className="font-companion text-3xl leading-tight text-pine sm:text-4xl">
        {greeting}
      </h1>
      <p className="font-companion text-xl leading-snug text-pine/80 sm:text-2xl">
        {words.map((w, i) => (
          <span
            key={i}
            className="inline-block transition-opacity duration-200"
            style={{ opacity: i < shown ? 1 : 0 }}
          >
            {w}
            {i < words.length - 1 ? "\u00A0" : ""}
          </span>
        ))}
      </p>
    </div>
  );
}
