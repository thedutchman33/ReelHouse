// `next/dynamic` → React.lazy + Suspense.
//
// The two call sites (WatchExtras, MoctaleInsightsLive) use it for code-split
// client components. `ssr: false` has no meaning in a client-rendered SPA —
// there is no server render to skip — so the option is accepted and ignored.
import { lazy, Suspense, type ComponentType, type ReactNode } from "react";

type Loader<P> = () => Promise<{ default: ComponentType<P> } | { [key: string]: unknown }>;

export default function dynamic<P extends Record<string, unknown>>(
  loader: Loader<P>,
  options?: { ssr?: boolean; loading?: ComponentType }
): ComponentType<P> {
  const Component = lazy(async () => {
    const module = await loader();
    if ("default" in module && typeof module.default === "function") {
      return { default: module.default as ComponentType<P> };
    }
    // A named-export loader: take the first exported component.
    const candidate = Object.values(module).find(
      (value): value is ComponentType<P> => typeof value === "function"
    );
    if (!candidate) throw new Error("next/dynamic: loader exported no component");
    return { default: candidate };
  });

  const Loading = options?.loading;

  function DynamicComponent(props: P): ReactNode {
    return (
      <Suspense fallback={Loading ? <Loading /> : null}>
        <Component {...props} />
      </Suspense>
    );
  }

  return DynamicComponent as ComponentType<P>;
}

export { dynamic };
