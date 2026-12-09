"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

// The feedback form is a Supabase-backed client component with its own state.
// Keeping it out of the initial bundle is free weight off every page: nothing
// in the footer is interactive until the reader has scrolled to the bottom.
const FeedbackForm = dynamic(() => import("./FeedbackForm"), {
  ssr: false,
  loading: () => <div className="h-40 rounded-xl bg-white/[0.03]" />,
});

export default function LazyFeedback() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (typeof IntersectionObserver === "undefined") {
      setShow(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setShow(true);
        observer.disconnect();
      },
      // Start the fetch before the form is on screen, so it is ready on arrival.
      { rootMargin: "600px 0px" }
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={hostRef} className="mt-5">
      {show ? <FeedbackForm /> : <div className="h-40 rounded-xl bg-white/[0.03]" />}
    </div>
  );
}
