import { Radio } from "lucide-react";
import { useEffect, useState } from "react";

import { usePrefersReducedMotion } from "@/lib/use-motion";

const INTRO_SLIDES = [
  { label: "CREATOR SIGNAL", title: "Developed by Abdul Rehman Shahid" },
  { label: "SPOILER PROTOCOL", title: "Every timeline follows its protected release order" },
  { label: "CROSS-PLATFORM ARCHIVE", title: "Your mission continues on web and mobile" },
] as const;


/**
 * The sign-in screen's rotating introduction. It does not announce itself to screen readers (no
 * live region), stops rotating while the pointer is over it or focus is inside it, and does not
 * rotate at all under reduced motion; the dots still switch slides by hand.
 */
export function DeveloperCarousel() {
  const [activeSlide, setActiveSlide] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const paused = hovered || focused || reducedMotion;

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setActiveSlide((current) => (current + 1) % INTRO_SLIDES.length);
    }, 4600);
    return () => window.clearInterval(timer);
  }, [paused]);

  const slide = INTRO_SLIDES[activeSlide];

  return (
    <section
      className="developer-carousel auth"
      role="region"
      aria-roledescription="carousel"
      aria-label="Doom Flix introduction"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <div className="carousel-signal" aria-hidden="true"><Radio size={15} /></div>
      <div className="carousel-message" key={slide.label}>
        <span>{slide.label}</span>
        <strong>{slide.title}</strong>
      </div>
      <div className="carousel-dots" aria-label="Choose introduction slide">
        {INTRO_SLIDES.map((item, index) => (
          <button
            key={item.label}
            type="button"
            className={index === activeSlide ? "active" : ""}
            onClick={() => setActiveSlide(index)}
            aria-label={`Show slide ${index + 1}: ${item.label.toLowerCase()}`}
            aria-current={index === activeSlide ? "true" : undefined}
          ><span /></button>
        ))}
      </div>
    </section>
  );
}
