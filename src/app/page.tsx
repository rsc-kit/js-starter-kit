import type { Metadata } from "@rsc-kit/core/metadata";
import type { CSSProperties, ReactNode } from "react";
import { Suspense } from "react";
import AppLogoIcon from "@/components/app-logo-icon";
import { WelcomeNav } from "@/components/welcome-nav";
import { kit } from "@/kit";

export const metadata: Metadata = { title: "Welcome" };

const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

// How a page of this kit arrives, drawn as the trace a request leaves. It is
// a picture of the order things happen in, not a measurement.
const trace: [string, ReactNode, string][] = [
    ["shell", <>layout, page and a <i>Suspense</i> fallback</>, "sent"],
    ["read", <>currentUser() <span className="text-[var(--kit-quiet)]">→ SQLite</span></>, "asked"],
    ["200", <>{"{ name: \"Ada\" }"}</>, "answered"],
    ["stream", <>&lt;WelcomeNav /&gt; into its boundary</>, "filled"],
];

// Everything but the nav is the same for every visitor, so the page is stored
// at build and the nav, which asks who is signed in, streams into it.
export default function Welcome() {
    return (
        <div className="relative isolate min-h-screen overflow-hidden bg-[var(--kit-paper)] text-[var(--kit-ink)] selection:bg-[var(--kit-mark)] selection:text-black">
            <div aria-hidden className="kit-grain pointer-events-none absolute inset-0 -z-10 opacity-[0.07] mix-blend-multiply dark:opacity-[0.05] dark:mix-blend-screen" />
            <AppLogoIcon
                aria-hidden
                className="kit-turn pointer-events-none absolute -right-[18vw] -bottom-[22vw] -z-10 size-[64vw] max-w-[920px] fill-current opacity-[0.045] lg:-right-[8vw] lg:-bottom-[14vw] lg:size-[52vw]"
            />

            <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-6 lg:px-10">
                <header className="kit-rise flex items-center justify-between border-b border-[var(--kit-rule)] py-5" style={delay(0)}>
                    <a href="/" className="flex items-center gap-2.5">
                        <AppLogoIcon className="size-6 fill-current" />
                        <span className="font-mono text-[13px] font-medium tracking-tight">rsc-kit</span>
                    </a>
                    <Suspense fallback={<nav className="h-[34px]" />}>
                        <WelcomeNav />
                    </Suspense>
                </header>

                <main className="grid flex-1 items-center gap-14 py-14 lg:grid-cols-12 lg:gap-10 lg:py-20">
                    <section className="lg:col-span-7">
                        <p className="kit-rise mb-7 flex items-center gap-3 font-mono text-[11px] tracking-[0.18em] text-[var(--kit-quiet)] uppercase" style={delay(80)}>
                            <span className="h-px w-8 bg-current" />
                            Starter kit · {kit.backend}
                        </p>

                        <h1 className="kit-rise font-display text-[clamp(3.1rem,7.4vw,6.4rem)] leading-[0.92] tracking-[-0.02em]" style={delay(160)}>
                            Rendered on the server.{" "}
                            <span className="relative inline-block pr-[0.06em] italic text-black">
                                <span aria-hidden className="absolute inset-x-[-0.1em] top-[0.2em] bottom-[0.02em] -z-10 -skew-x-6 bg-[var(--kit-mark)]" />
                                Answered
                            </span>{" "}
                            by {kit.backend}.
                        </h1>

                        <p className="kit-rise mt-8 max-w-[34rem] text-[15px] leading-relaxed text-[var(--kit-quiet)]" style={delay(260)}>
                            Every page here is a React Server Component. The process that
                            renders it is the backend: it reads the session and the database
                            itself, and decides whether this visitor may see the page at all.
                        </p>

                        <div className="kit-rise mt-10 flex flex-wrap items-center gap-3" style={delay(340)}>
                            <a
                                href={kit.docs}
                                target="_blank"
                                className="group inline-flex items-center gap-2 rounded-full bg-[var(--kit-ink)] px-5 py-2.5 text-sm font-medium text-[var(--kit-paper)] transition-transform hover:-translate-y-0.5"
                            >
                                Read the guide
                                <span className="transition-transform group-hover:translate-x-0.5">→</span>
                            </a>
                            <a
                                href={kit.repository}
                                target="_blank"
                                className="inline-flex items-center gap-2 rounded-full border border-[var(--kit-rule)] px-5 py-2.5 text-sm font-medium transition-colors hover:border-[var(--kit-ink)]"
                            >
                                Source
                            </a>
                        </div>
                    </section>

                    <section className="kit-rise lg:col-span-5" style={delay(420)} aria-label="How a page arrives">
                        <figure className="overflow-hidden rounded-2xl bg-[oklch(0.16_0.004_95)] text-[oklch(0.93_0.006_95)] shadow-[0_1px_0_oklch(1_0_0/0.06)_inset,0_30px_60px_-20px_oklch(0_0_0/0.45)] ring-1 ring-black/5 dark:bg-[oklch(0.19_0.004_95)] dark:ring-white/10">
                            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3 font-mono text-[11px] text-white/50">
                                <span>
                                    <span className="text-white/90">GET</span> /
                                </span>
                                <span className="flex items-center gap-2">
                                    <span className="kit-pulse size-1.5 rounded-full bg-[var(--kit-mark)]" />
                                    streaming
                                </span>
                            </div>
                            <ol className="space-y-0.5 px-2 py-3 font-mono text-[12.5px]">
                                {trace.map(([step, what, state], i) => (
                                    <li
                                        key={step}
                                        className="kit-line grid grid-cols-[3.75rem_1fr_auto] items-baseline gap-3 rounded-md px-3 py-2 hover:bg-white/[0.04]"
                                        style={delay(700 + i * 260)}
                                    >
                                        <span className={step === "read" ? "text-[var(--kit-mark)]" : "text-white/45"}>{step}</span>
                                        <span className="truncate">{what}</span>
                                        <span className="text-[10.5px] tracking-wider text-white/35 uppercase">{state}</span>
                                    </li>
                                ))}
                            </ol>
                            <figcaption className="border-t border-white/10 px-5 py-3 text-[12px] leading-relaxed text-white/50">
                                This page was stored at build. Only the nav waits on the request, so
                                everything else is on screen before it asks.
                            </figcaption>
                        </figure>
                    </section>
                </main>

                <footer className="kit-rise grid gap-px border-t border-[var(--kit-rule)] py-8 sm:grid-cols-3" style={delay(560)}>
                    {kit.where.map(([path, what], i) => (
                        <div key={path} className="py-3 sm:pr-8">
                            <p className="mb-1.5 font-mono text-[11px] text-[var(--kit-quiet)]">0{i + 1}</p>
                            <p className="font-mono text-[13px] font-medium">{path}</p>
                            <p className="mt-1 text-[13px] leading-snug text-[var(--kit-quiet)]">{what}</p>
                        </div>
                    ))}
                </footer>
            </div>
        </div>
    );
}
