"use client";

import { useEffect, useState } from "react";
import { Maximize2, X, Check } from "lucide-react";
import { toast } from "sonner";
import {
  AVATAR_IDS,
  Avatar,
  Button,
  Chip,
  Countdown,
  Eyebrow,
  Field,
  Heading,
  IconButton,
  Label,
  Lead,
  Panel,
  PixelNumber,
  ScriptWord,
  Skeleton,
  type ButtonTone,
  type ChipTone,
  type PanelTone,
} from "@/components/ui";
import { ProtectedImage, ScreenGuard } from "@/components/protect";

const WRAP = "mx-auto w-full max-w-[80rem] px-[clamp(1rem,3vw,3rem)]";

function Section({ title, children, note }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line py-[clamp(2.5rem,5vw,4rem)]">
      <div className="mb-8 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
        <Label as="h2" className="text-ink">
          {title}
        </Label>
        {note && <p className="max-w-[52ch] text-[0.9375rem] font-light text-ink/60">{note}</p>}
      </div>
      {children}
    </section>
  );
}

/** Two demo pictures drawn on a canvas and handed out as blob: URLs (fetch works on those). */
function useDemoImages() {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    let made: string[] = [];
    let cancelled = false;
    const draw = (w: number, h: number, a: string, b: string, c: string) =>
      new Promise<string>((resolve) => {
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        const g = cv.getContext("2d")!;
        g.fillStyle = a;
        g.fillRect(0, 0, w, h);
        g.fillStyle = b;
        g.beginPath();
        g.arc(w * 0.68, h * 0.36, Math.min(w, h) * 0.2, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = c;
        for (let i = 0; i < 6; i++) {
          const y = h * 0.6 + i * h * 0.07;
          g.beginPath();
          g.moveTo(0, y);
          for (let x = 0; x <= w; x += 20) g.lineTo(x, y + Math.sin(x / 38 + i) * 9);
          g.lineTo(w, h);
          g.lineTo(0, h);
          g.fill();
          g.globalAlpha = 0.8;
        }
        g.globalAlpha = 1;
        cv.toBlob((blob) => resolve(URL.createObjectURL(blob!)), "image/png");
      });
    Promise.all([draw(1200, 900, "#1a4ff1", "#fb87d0", "#0a0a0a"), draw(900, 1200, "#f5f6fa", "#1a4ff1", "#fb87d0")]).then(
      (u) => {
        made = u;
        if (cancelled) u.forEach((x) => URL.revokeObjectURL(x));
        else setUrls(u);
      },
    );
    return () => {
      cancelled = true;
      made.forEach((x) => URL.revokeObjectURL(x));
    };
  }, []);
  return urls;
}

/** A 30 s question timer that loops, driven like the real one (remainingMs from a clock). */
function useLoopTimer(totalMs: number) {
  const [start, setStart] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(totalMs);
  useEffect(() => {
    if (start === null) return;
    const id = window.setInterval(() => {
      const left = totalMs - (Date.now() - start);
      if (left <= -1500) setStart(Date.now());
      setRemaining(Math.max(0, left));
    }, 250);
    return () => window.clearInterval(id);
  }, [start, totalMs]);
  useEffect(() => {
    const t = window.setTimeout(() => setStart(Date.now()), 0);
    return () => window.clearTimeout(t);
  }, []);
  return { remaining, restart: () => setStart(Date.now()), jumpToWarn: () => setStart(Date.now() - (totalMs - 7000)) };
}

export function Showcase() {
  const images = useDemoImages();
  const timer = useLoopTimer(30_000);
  const [score, setScore] = useState(1250);
  const [loading, setLoading] = useState(false);
  const [guardOn, setGuardOn] = useState(false);
  const [code, setCode] = useState("");

  const tonesOnWhite: ButtonTone[] = ["blue", "ink", "pink", "quiet"];
  const chipTones: ChipTone[] = ["neutral", "white", "blue", "pink", "ink", "live", "reconnecting", "offline"];
  const panelTones: PanelTone[] = ["white", "ink", "blue", "pink", "dim"];

  return (
    <main className="pb-24">
      <header className={`${WRAP} pb-[clamp(3rem,6vw,5rem)] pt-[clamp(4rem,10vw,7rem)] text-center`}>
        <Eyebrow dot className="justify-center">
          Design system · dev only
        </Eyebrow>
        <Heading as="h1" size="display" script="imposter" align="center" className="mt-5">
          Find the imposter image
        </Heading>
        <Lead className="mx-auto mt-6 text-center">
          Every component in every tone and state, so screens can be built from parts that already look right.
        </Lead>
      </header>

      <div className={WRAP}>
        <Section title="Type" note="Light Geist with tight tracking, one pink script word per heading, pixel kickers.">
          <div className="grid gap-8">
            <Heading as="p" size="xl" script="fake">
              Which one is fake?
            </Heading>
            <Heading as="p" size="lg" script="real">
              Pick the real one
            </Heading>
            <Heading as="p" size="md" script="locked">
              Answer locked in
            </Heading>
            <Heading as="p" size="sm">
              Small heading for list rows
            </Heading>
            <div className="flex flex-wrap items-center gap-6">
              <Eyebrow>Round 2 · Pick 1 of 2</Eyebrow>
              <Eyebrow dot>Live now</Eyebrow>
              <Label>Players</Label>
              <span className="text-[1.25rem] font-light">
                Inline <ScriptWord>script</ScriptWord> word
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Panel tone="ink" padding="md">
                <Eyebrow ground="dark">On ink</Eyebrow>
                <Heading as="p" size="lg" script="here" ground="dark" className="mt-3">
                  Finalists start here
                </Heading>
                <Lead ground="dark" className="mt-3 text-[1rem]">
                  Script stays pink on ink.
                </Lead>
              </Panel>
              <Panel tone="blue" padding="md">
                <Eyebrow ground="blue">On blue</Eyebrow>
                <Heading as="p" size="lg" script="one" ground="blue" className="mt-3">
                  Two images, one fake
                </Heading>
                <Lead ground="blue" className="mt-3 text-[1rem]">
                  Script uses pink-soft on blue.
                </Lead>
              </Panel>
              <Panel tone="pink" padding="md">
                <Eyebrow ground="pink" dot>
                  On pink
                </Eyebrow>
                <Heading as="p" size="lg" script="won" ground="pink" className="mt-3">
                  You won
                </Heading>
                <Lead ground="pink" className="mt-3 text-[1rem]">
                  Ink only on pink.
                </Lead>
              </Panel>
            </div>
          </div>
        </Section>

        <Section title="Buttons" note="Pill + chevron disc. Hover nudges the chevron (mouse only); press scales to 0.98.">
          <div className="grid gap-6">
            {(["md", "lg"] as const).map((size) => (
              <div key={size} className="flex flex-wrap items-center gap-3">
                {tonesOnWhite.map((tone) => (
                  <Button key={tone} tone={tone} size={size}>
                    {tone === "blue" ? "Join game" : tone === "ink" ? "Lock answer" : tone === "pink" ? "Claim prize" : "Not now"}
                  </Button>
                ))}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <Button href="/dev/ui#states">As a link</Button>
              <Button disabled>Disabled</Button>
              <Button tone="ink" loading={loading} onClick={() => { setLoading(true); window.setTimeout(() => setLoading(false), 1800); }}>
                {loading ? "Joining" : "Press for loading"}
              </Button>
              <Button tone="quiet" icon={null}>
                No disc
              </Button>
              <Button tone="blue" icon={<Check className="size-[18px]" strokeWidth={2.6} />}>
                Custom icon
              </Button>
              <IconButton label="Zoom">
                <Maximize2 className="size-[18px]" strokeWidth={2.2} />
              </IconButton>
              <IconButton label="Close" tone="ink">
                <X className="size-[18px]" strokeWidth={2.2} />
              </IconButton>
            </div>
            <div className="grid gap-3 md:grid-cols-3">
              <Panel tone="blue" padding="md" className="flex flex-wrap items-center gap-3">
                <Button tone="light">Light on blue</Button>
                <Button tone="light" size="lg">
                  Start
                </Button>
              </Panel>
              <Panel tone="ink" padding="md" className="flex flex-wrap items-center gap-3">
                <Button tone="light">Light on ink</Button>
                <Button tone="pink">Pink on ink</Button>
              </Panel>
              <Panel tone="pink" padding="md" className="flex flex-wrap items-center gap-3">
                <Button tone="ink">Ink on pink</Button>
                <Button tone="light">Light</Button>
              </Panel>
            </div>
            <div className="max-w-sm">
              <Button block size="lg">
                Block width
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Panels" note="Radius tile 20 · panel 28 · stage 40. White panels carry a hairline.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {panelTones.map((tone) => (
              <Panel key={tone} tone={tone} padding="md" className="min-h-40">
                <Eyebrow ground={tone === "ink" ? "dark" : tone === "blue" ? "blue" : tone === "pink" ? "pink" : "light"}>{tone}</Eyebrow>
                <p className="mt-6 text-[1.5rem] font-light tracking-[-0.03em]">Panel</p>
              </Panel>
            ))}
          </div>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {(["tile", "panel", "stage"] as const).map((r) => (
              <Panel key={r} tone="dim" radius={r} padding="lg" className="min-h-36">
                <Label>radius {r}</Label>
              </Panel>
            ))}
          </div>
        </Section>

        <Section title="Numbers" note="Geist Pixel Square, tabular. Score uses countUp.">
          <div className="flex flex-wrap items-end gap-x-10 gap-y-6">
            <PixelNumber value={7} pad={2} size="sm" />
            <PixelNumber value={42} size="md" />
            <PixelNumber value="AB12CD" size="lg" className="text-blue" />
            <PixelNumber value={score} size="xl" countUp format={(n) => Math.round(n).toLocaleString("en-IN")} />
            <Button tone="quiet" onClick={() => setScore((s) => s + 150 + Math.round(Math.random() * 100))}>
              Add points
            </Button>
          </div>
        </Section>

        <Section title="Countdown" note="Ring glides between server readings; pink in the last 5 s with a small tick.">
          <div className="flex flex-wrap items-center gap-8">
            <Countdown remainingMs={timer.remaining} totalMs={30_000} size="sm" />
            <Countdown remainingMs={timer.remaining} totalMs={30_000} size="md" />
            <Countdown remainingMs={timer.remaining} totalMs={30_000} size="lg" />
            <Panel tone="ink" padding="sm" radius="panel">
              <Countdown remainingMs={timer.remaining} totalMs={30_000} size="md" ground="dark" />
            </Panel>
            <Panel tone="blue" padding="sm" radius="panel">
              <Countdown remainingMs={timer.remaining} totalMs={30_000} size="md" ground="blue" />
            </Panel>
            <Countdown remainingMs={4200} totalMs={30_000} size="md" running={false} />
            <div className="flex gap-2">
              <Button tone="quiet" icon={null} onClick={timer.restart}>
                Restart
              </Button>
              <Button tone="quiet" icon={null} onClick={timer.jumpToWarn}>
                Jump to 7 s
              </Button>
            </div>
          </div>
        </Section>

        <Section title="Avatars" note="DiceBear adventurer-neutral, 12 seeds, brand grounds. Drawn in the browser.">
          <div className="flex flex-wrap gap-4">
            {AVATAR_IDS.map((id) => (
              <figure key={id} className="flex flex-col items-center gap-2">
                <Avatar id={id} size={72} />
                <figcaption className="font-pixel text-[0.75rem] uppercase text-ink/60">{id}</figcaption>
              </figure>
            ))}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-5">
            <Avatar id="tide" size={32} />
            <Avatar id="tide" size={48} ring />
            <Avatar id="coral" size={64} ring="blue" />
            <Avatar id="reef" size={96} ring="pink" label="Reef" />
            <Panel tone="ink" padding="sm">
              <Avatar id="kelp" size={48} ring="white" />
            </Panel>
          </div>
        </Section>

        <Section title="Chips">
          <div className="flex flex-wrap gap-2">
            {chipTones.map((tone) => (
              <Chip key={tone} tone={tone}>
                {tone === "reconnecting" ? "Reconnecting" : tone === "live" ? "Live" : tone === "offline" ? "Offline" : tone}
              </Chip>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {chipTones.map((tone) => (
              <Chip key={tone} tone={tone} size="sm">
                {tone}
              </Chip>
            ))}
          </div>
        </Section>

        <Section title="Fields" note="Label above, error below. 2px blue focus ring; pink-deep when invalid.">
          <div id="states" className="grid max-w-3xl gap-6 md:grid-cols-2">
            <Field label="Your name" placeholder="e.g. Sooraya" hint="Up to 24 letters. Shown on the leaderboard." maxLength={24} />
            <Field label="Your name" defaultValue="admin" error="That name is taken in this game." />
            <Field
              label="Game code"
              size="lg"
              pixel
              placeholder="ABC123"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              autoComplete="off"
              inputMode="text"
            />
            <Field label="Password" type="password" disabled placeholder="Disabled" />
          </div>
        </Section>

        <Section title="Skeleton">
          <div className="grid max-w-3xl grid-cols-[auto_1fr] items-center gap-4">
            <Skeleton className="size-12 rounded-full" />
            <div className="grid gap-2">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/3" />
            </div>
            <Skeleton className="col-span-2 aspect-[16/7] w-full rounded-panel" />
          </div>
        </Section>

        <Section title="Toasts" note="Sonner, unstyled and dressed as an ink tile.">
          <div className="flex flex-wrap gap-3">
            <Button tone="quiet" icon={null} onClick={() => toast("Game code copied")}>
              Default
            </Button>
            <Button tone="quiet" icon={null} onClick={() => toast.success("Answer locked in", { description: "Wait for the reveal." })}>
              Success
            </Button>
            <Button tone="quiet" icon={null} onClick={() => toast.error("Time's up", { description: "Answers closed for this question." })}>
              Error
            </Button>
            <Button
              tone="quiet"
              icon={null}
              onClick={() => toast("Player removed", { action: { label: "Undo", onClick: () => toast("Restored") } })}
            >
              With action
            </Button>
          </div>
        </Section>

        <Section
          title="ProtectedImage"
          note="Canvas only, no <img>. Watermark tiled into the pixels. Long-press and right-click do nothing."
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {images[0] && (
              <ProtectedImage src={images[0]} alt="Demo: a pink sun over a blue sea" className="aspect-square w-full rounded-tile" />
            )}
            {images[0] && (
              <ProtectedImage
                src={images[0]}
                alt="Demo with watermark"
                watermark="Sooraya K"
                className="aspect-square w-full rounded-tile"
              />
            )}
            {images[1] && (
              <ProtectedImage src={images[1]} alt="Demo, contain fit" fit="contain" className="aspect-square w-full rounded-tile" />
            )}
            <ProtectedImage src="data:text/plain,not-an-image" alt="Demo: broken image" className="aspect-square w-full rounded-tile" />
          </div>
          <Panel tone="ink" padding="sm" className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
            {images[1] && (
              <ProtectedImage src={images[1]} alt="Demo on ink" ground="dark" className="aspect-[3/4] w-full rounded-tile" />
            )}
            <ProtectedImage src="data:text/plain,nope" alt="Demo: broken on ink" ground="dark" className="aspect-[3/4] w-full rounded-tile" />
          </Panel>
        </Section>

        <Section
          title="ScreenGuard"
          note="Turn it on, then switch tabs, click outside the window or press the button below to see the pause."
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Button tone={guardOn ? "ink" : "quiet"} icon={null} onClick={() => setGuardOn((v) => !v)}>
              {guardOn ? "Guard on" : "Guard off"}
            </Button>
            <Button
              tone="quiet"
              icon={null}
              disabled={!guardOn}
              onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "PrintScreen", code: "PrintScreen" }))}
            >
              Simulate PrintScreen
            </Button>
            {guardOn && <Chip tone="live">Guarding</Chip>}
          </div>
          <ScreenGuard enabled={guardOn} watermark={guardOn ? "Sooraya K · AB12CD" : undefined}>
            <Panel tone="dim" padding="md" className="grid gap-4 md:grid-cols-[1fr_auto] md:items-center">
              <div>
                <Eyebrow>Round 1 · AI or human</Eyebrow>
                <Heading as="p" size="lg" script="human" className="mt-3">
                  Is this AI or human?
                </Heading>
                <p className="mt-3 max-w-[48ch] font-light text-ink/70">
                  Try selecting this text or right-clicking the picture while the guard is on.
                </p>
              </div>
              {images[0] && (
                <ProtectedImage src={images[0]} alt="Guarded demo" watermark="Sooraya K" className="aspect-[4/3] w-full rounded-tile md:w-80" />
              )}
            </Panel>
          </ScreenGuard>
        </Section>
      </div>
    </main>
  );
}
