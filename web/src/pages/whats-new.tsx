// ---------------------------------------------------------------------------
// What's New route (/whats-new).
// ---------------------------------------------------------------------------
import WhatsNewView from "@/components/whats-new/WhatsNewView";

export function WhatsNewPage() {
  return (
    <div className="red-accent relative isolate min-h-[100dvh] overflow-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(900px_500px_at_30%_-10%,rgba(255,255,255,0.04),transparent_60%)]"
      />
      <WhatsNewView />
    </div>
  );
}
