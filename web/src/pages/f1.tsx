// ---------------------------------------------------------------------------
// Formula 1 route (/f1).
// ---------------------------------------------------------------------------
import SectionLiveStamp from "@/components/live/SectionLiveStamp";
import F1Dashboard from "@/components/f1/F1Dashboard";

export function F1Page() {
  return (
    <div className="f1-root relative isolate container-rh pb-8 pt-20 lg:pt-14">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/f1/brand/f1-logo.svg"
          alt=""
          draggable={false}
          className="absolute -right-[12%] top-[6%] w-[min(1340px,118vw)] max-w-none select-none opacity-[0.065] [filter:brightness(0)_invert(1)] [mask-image:radial-gradient(62%_62%_at_50%_45%,#000_32%,transparent_100%)]"
        />
      </div>

      <header className="relative mb-8">
        <p className="eyebrow">Motorsport · Live Data</p>
        <div className="mt-2 flex flex-wrap items-center gap-3 sm:gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/f1/brand/f1-logo.svg"
            alt="Formula 1 logo"
            width={120}
            height={30}
            draggable={false}
            className="h-9 w-auto shrink-0 sm:h-11"
          />
          <div className="min-w-0">
            <SectionLiveStamp kind="f1" />
            <h1 className="font-f1 text-4xl font-bold uppercase leading-none tracking-wide text-[#e10600] sm:text-5xl">
              Formula 1
            </h1>
          </div>
        </div>
        <p className="mt-2 text-sm text-muted">
          Race weekends, session countdowns and live driver telemetry — real OpenF1 data.
        </p>
      </header>
      <F1Dashboard />
    </div>
  );
}
