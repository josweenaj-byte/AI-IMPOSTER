"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useSyncExternalStore } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Field } from "@/components/ui";
import { cn } from "@/lib/cn";
import { deleteGame, updateGame } from "@/lib/client/api";
import { DEFAULT_SETTINGS } from "@/lib/game/rules";
import { FINALIST_COUNT, ROUNDS, type GameSettings, type PerRound, type Round } from "@/lib/game/types";
import { adminCard } from "./admin-ui";
import { ConfirmDialog } from "./confirm-dialog";
import { SectionHead, Toggle, ToolButton } from "./controls";
import { ROUND_META } from "./format";
import { useGameConsole } from "./game-console";
import { errorMessage, useAction } from "./use-action";

type PerRoundKey = "roundTimers" | "roundPoints" | "speedBonusMax";
type R = keyof PerRound<number>;

/** Form state: numbers as typed text so a field can be empty mid-edit. */
type Form = {
  finalistCount: GameSettings["finalistCount"];
  roundTimers: PerRound<string>;
  roundPoints: PerRound<string>;
  speedBonusMax: PerRound<string>;
  finaleResetScores: boolean;
  mirrorImagesToPlayers: boolean;
  autoRevealOnTimeout: boolean;
  autoAdvanceDelaySec: string;
  fastAdvanceWhenAllAnswered: boolean;
};

/** Same ranges normalizeSettings clamps to; here they are errors instead of silent clamps. */
const LIMITS: Record<PerRoundKey | "autoAdvanceDelaySec", { min: number; max: number; unit: string }> = {
  roundTimers: { min: 5, max: 120, unit: "s" },
  roundPoints: { min: 10, max: 10_000, unit: "pts" },
  speedBonusMax: { min: 0, max: 10_000, unit: "pts" },
  autoAdvanceDelaySec: { min: 0, max: 15, unit: "s" },
};

const KEYS: R[] = ["1", "2", "3", "4"];

/** The three per-round rules: the table's rows on wide screens, each round's fields on phones. */
const RULE_ROWS = [
  ["roundTimers", "Timer", "Seconds to answer, 5–120"],
  ["roundPoints", "Points", "For a right answer, 10 or more"],
  ["speedBonusMax", "Speed bonus", "Most extra points for an instant answer; shrinks to 0 at the buzzer"],
] as const;

/** How points are won and lost, shown under the Points rule. */
const POINTS_NOTE =
  "A wrong answer costs what a right one earns. On multi-picture questions each picture counts for an equal share, so random guessing averages zero. Totals can go below zero.";

/** Below 48rem the per-round table would scroll sideways, so phones get one card per round. */
const NARROW = "(max-width: 47.99rem)";
function subscribeNarrow(cb: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function useNarrow() {
  return useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
}
const perRoundText = (p: PerRound<number>): PerRound<string> => ({ "1": String(p["1"]), "2": String(p["2"]), "3": String(p["3"]), "4": String(p["4"]) });

function toForm(s: GameSettings): Form {
  return {
    ...s,
    roundTimers: perRoundText(s.roundTimers),
    roundPoints: perRoundText(s.roundPoints),
    speedBonusMax: perRoundText(s.speedBonusMax),
    autoAdvanceDelaySec: String(s.autoAdvanceDelaySec),
  };
}

function checkNumber(text: string, key: keyof typeof LIMITS): string | null {
  const { min, max } = LIMITS[key];
  if (text.trim() === "") return "Required";
  const n = Number(text);
  if (!Number.isFinite(n) || !Number.isInteger(n)) return "Whole numbers only";
  if (n < min || n > max) return `${min}–${max}`;
  return null;
}

function validate(f: Form) {
  const errors: Record<string, string> = {};
  for (const key of ["roundTimers", "roundPoints", "speedBonusMax"] as const) {
    for (const r of KEYS) {
      const e = checkNumber(f[key][r], key);
      if (e) errors[`${key}.${r}`] = e;
    }
  }
  const d = checkNumber(f.autoAdvanceDelaySec, "autoAdvanceDelaySec");
  if (d) errors.autoAdvanceDelaySec = d;
  return errors;
}

function toSettings(f: Form): GameSettings {
  const nums = (p: PerRound<string>): PerRound<number> => ({ "1": Number(p["1"]), "2": Number(p["2"]), "3": Number(p["3"]), "4": Number(p["4"]) });
  return {
    ...f,
    roundTimers: nums(f.roundTimers),
    roundPoints: nums(f.roundPoints),
    speedBonusMax: nums(f.speedBonusMax),
    autoAdvanceDelaySec: Number(f.autoAdvanceDelaySec),
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Timers, points and speed bonus per round, the finale rules and the flow switches. Edits are
 * local until "Save settings"; ranges match normalizeSettings and show inline. "Defaults" fills
 * the house values (still needs a save). Below: rename, rehearsal flag, delete.
 */
export function SettingsTab() {
  const { game } = useGameConsole();
  const saved = game.settings;
  const [form, setForm] = useState<Form>(() => toForm(saved));
  const narrow = useNarrow();
  const [base, setBase] = useState<GameSettings>(saved);
  const { run, pending } = useAction();

  const dirty = !same(toForm(base), form);
  // The server row changed under us (qualify sets finalistCount, another tab saved): follow it
  // unless there are unsaved edits.
  if (!same(base, saved) && !dirty) {
    setBase(saved);
    setForm(toForm(saved));
  }

  const errors = validate(form);
  const invalid = Object.keys(errors).length > 0;
  const isDefault = same(toForm(DEFAULT_SETTINGS), form);

  const setRound = (key: PerRoundKey, r: R, v: string) => setForm((f) => ({ ...f, [key]: { ...f[key], [r]: v } }));

  const save = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (invalid || !dirty) return;
    const next = toSettings(form);
    const res = await run("save", () => updateGame(game.id, { settings: next }), { success: "Settings saved" });
    if (res) {
      setBase(res.settings);
      setForm(toForm(res.settings));
    }
  };

  return (
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <form onSubmit={save} noValidate className="flex min-w-0 flex-col gap-8" aria-labelledby="settings-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHead as="h2" title={<span id="settings-title">Game rules</span>} />
          <ToolButton
            size="sm"
            tone="quiet"
            icon={<RotateCcw aria-hidden />}
            disabled={isDefault}
            onClick={() => setForm(toForm(DEFAULT_SETTINGS))}
            title="Fill in the house defaults (save to apply)"
          >
            Defaults
          </ToolButton>
        </div>

        {narrow ? (
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="sr-only">Per round</legend>
            {KEYS.map((r) => (
              <div key={r} className={cn(adminCard, "rounded-[22px] p-4")}>
                <p className="flex items-baseline gap-2">
                  <span className="font-pixel text-[0.8125rem] uppercase leading-none text-ink/60">Round {r}</span>
                  <span className="text-[0.9375rem] font-semibold text-ink">{ROUND_META[Number(r) as Round].name}</span>
                </p>
                <div className="mt-3 grid grid-cols-3 gap-2">
                  {RULE_ROWS.map(([key, label]) => (
                    <div key={key} className="min-w-0">
                      <p className="mb-1.5 text-[0.75rem] font-medium text-ink/70">{label}</p>
                      <NumberCell
                        label={`${label}, round ${r}`}
                        value={form[key][r]}
                        unit={LIMITS[key].unit}
                        error={errors[`${key}.${r}`]}
                        changed={form[key][r] !== String(base[key][r])}
                        onChange={(v) => setRound(key, r, v)}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
            <p className="px-1 text-[0.75rem] font-light leading-snug text-ink/60">Points: {POINTS_NOTE}</p>
          </fieldset>
        ) : (
        <fieldset className={cn(adminCard, "min-w-0")}>
          <legend className="sr-only">Per round</legend>
          <table className="w-full min-w-[40rem] border-collapse text-left">
            <thead>
              <tr>
                <th scope="col" className="w-[30%] py-4 pl-6 pr-3 text-[0.6875rem] font-medium uppercase tracking-[0.14em] text-ink/60">
                  Per round
                </th>
                {ROUNDS.map((r) => (
                  <th key={r} scope="col" className="px-2 py-4 align-bottom">
                    <span className="block font-pixel text-[0.8125rem] uppercase leading-none text-ink/60">Round {r}</span>
                    <span className="mt-1.5 block text-[0.8125rem] font-normal text-ink">{ROUND_META[r].name}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RULE_ROWS.map(([key, label, help]) => (
                <tr key={key} className="border-t border-line">
                  <th scope="row" className="py-4 pl-6 pr-3 align-top font-normal">
                    <span className="block text-[0.9375rem] font-medium">{label}</span>
                    <span className="mt-0.5 block text-[0.75rem] font-light leading-snug text-ink/60">{help}</span>
                    {key === "roundPoints" && (
                      <span className="mt-1.5 block text-[0.75rem] font-light leading-snug text-ink/60">{POINTS_NOTE}</span>
                    )}
                  </th>
                  {KEYS.map((r) => (
                    <td key={r} className="px-2 py-4 align-top">
                      <NumberCell
                        label={`${label}, round ${r}`}
                        value={form[key][r]}
                        unit={LIMITS[key].unit}
                        error={errors[`${key}.${r}`]}
                        changed={form[key][r] !== String(base[key][r])}
                        onChange={(v) => setRound(key, r, v)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </fieldset>
        )}

        <div className="grid gap-4 lg:grid-cols-2">
          <fieldset className={cn(adminCard, "flex flex-col gap-5 p-6 sm:p-6")}>
            <legend className="contents">
              <span className="text-[0.75rem] font-medium uppercase tracking-[0.14em] text-ink/70">Finale</span>
            </legend>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-[0.9375rem] font-medium">Finalists</p>
                <p className="mt-1 text-[0.8125rem] font-light text-ink/65">The top teams by score go through to round 4.</p>
              </div>
              <p className="shrink-0 text-[0.9375rem] font-semibold tabular-nums">Top {FINALIST_COUNT}</p>
            </div>
            <Toggle
              checked={form.finaleResetScores}
              onChange={(v) => setForm((f) => ({ ...f, finaleResetScores: v }))}
              label="Finale starts from zero"
              description="The podium ranks finale points only. Off: finale points add to the overall score."
            />
          </fieldset>

          <fieldset className={cn(adminCard, "flex flex-col gap-5 p-6 sm:p-6")}>
            <legend className="contents">
              <span className="text-[0.75rem] font-medium uppercase tracking-[0.14em] text-ink/70">Flow</span>
            </legend>
            <Toggle
              checked={form.autoRevealOnTimeout}
              onChange={(v) => setForm((f) => ({ ...f, autoRevealOnTimeout: v }))}
              label="Reveal when time is up"
              description="Off: the timer stops at 0 and you press Reveal."
            />
            <Toggle
              checked={form.fastAdvanceWhenAllAnswered}
              onChange={(v) => setForm((f) => ({ ...f, fastAdvanceWhenAllAnswered: v }))}
              label="Reveal once everyone answered"
              description="Counts players online in the last 30 seconds."
            />
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-[0.9375rem] font-medium">Auto-advance delay</p>
                <p className="mt-1 text-[0.8125rem] font-light text-ink/65">Seconds the reveal stays up in an auto-run round, 0–15.</p>
              </div>
              <NumberCell
                label="Auto-advance delay"
                value={form.autoAdvanceDelaySec}
                unit="s"
                error={errors.autoAdvanceDelaySec}
                changed={form.autoAdvanceDelaySec !== String(base.autoAdvanceDelaySec)}
                onChange={(v) => setForm((f) => ({ ...f, autoAdvanceDelaySec: v }))}
              />
            </div>
            <Toggle
              checked={form.mirrorImagesToPlayers}
              onChange={(v) => setForm((f) => ({ ...f, mirrorImagesToPlayers: v }))}
              label="Show images on phones"
              description="Off: images only on the projector; phones show the answer buttons."
            />
          </fieldset>
        </div>

        <div
          className={cn(
            "sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-full bg-ink py-2 pl-6 pr-2 text-white",
            "transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
            dirty ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-2 opacity-0",
          )}
          aria-hidden={!dirty}
        >
          <p className="text-[0.875rem] font-light">
            {invalid ? <span className="text-pink">Fix the highlighted values to save.</span> : "Unsaved changes. They apply from the next question."}
          </p>
          <div className="flex gap-2">
            <ToolButton tone="outline" className="bg-white/10 text-white ring-white/15" tabIndex={dirty ? 0 : -1} onClick={() => setForm(toForm(base))}>
              Discard
            </ToolButton>
            <ToolButton type="submit" tone="blue" disabled={invalid} pending={pending("save")} tabIndex={dirty ? 0 : -1}>
              Save settings
            </ToolButton>
          </div>
        </div>
      </form>

      <GameDetails />
    </div>
  );
}

function NumberCell({
  label,
  value,
  unit,
  error,
  changed,
  onChange,
}: {
  label: string;
  value: string;
  unit: string;
  error?: string;
  changed: boolean;
  onChange: (v: string) => void;
}) {
  const id = useId();
  return (
    <div className="w-[6.5rem]">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode="numeric"
          value={value}
          onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 5))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : undefined}
          className={cn(
            "h-11 w-full rounded-[0.875rem] bg-white pl-3.5 pr-10 font-pixel text-[1rem] tabular-nums text-ink ring-1 ring-inset outline-none transition-shadow duration-150",
            "focus:ring-2 focus:ring-blue",
            error ? "ring-2 ring-pink-deep focus:ring-pink-deep" : changed ? "bg-blue-50/60 ring-blue/40" : "ring-line",
          )}
        />
        <span aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.75rem] font-light text-ink/60">
          {unit}
        </span>
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1 text-[0.75rem] font-medium text-pink-deep">
          {error}
        </p>
      )}
    </div>
  );
}

/** Name, rehearsal flag, and deleting the whole game. */
function GameDetails() {
  const { game } = useGameConsole();
  const router = useRouter();
  const { run, pending } = useAction();
  const [name, setName] = useState(game.name);
  const [baseName, setBaseName] = useState(game.name);
  const [confirmDelete, setConfirmDelete] = useState(false);
  if (game.name !== baseName && name === baseName) {
    setBaseName(game.name);
    setName(game.name);
  }
  const nameDirty = name.trim() !== game.name;

  return (
    <aside className="flex flex-col gap-4 xl:pt-[4.25rem]">
      <form
        className={cn(adminCard, "flex flex-col gap-5 p-6")}
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (!name.trim() || !nameDirty) return;
          const res = await run("rename", () => updateGame(game.id, { name: name.trim() }), { success: "Renamed" });
          if (res) setBaseName(res.name);
        }}
      >
        <SectionHead as="h2" title="This game" />
        <Field
          label="Name"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          error={name.trim() ? undefined : "Give the game a name."}
          trailing={
            nameDirty && name.trim() ? (
              <ToolButton type="submit" size="sm" tone="blue" pending={pending("rename")} className="h-9">
                Save
              </ToolButton>
            ) : undefined
          }
          inputClassName={nameDirty ? "pr-24" : undefined}
        />
        <Toggle
          checked={game.rehearsal}
          pending={pending("rehearsal")}
          onChange={(v) => void run("rehearsal", () => updateGame(game.id, { rehearsal: v }), { success: v ? "Marked as a rehearsal" : "Marked as live" })}
          label="Rehearsal"
          description="A practice run, marked as such in the games list."
        />
      </form>

      <div className={cn(adminCard, "flex flex-col gap-3 p-6")}>
        <SectionHead as="h2" title="Danger zone" />
        <p className="text-[0.8125rem] font-light leading-relaxed text-ink/65">
          Deleting removes the game with its questions, images, players and answers.
        </p>
        <ToolButton tone="danger" icon={<Trash2 aria-hidden />} className="self-start" onClick={() => setConfirmDelete(true)}>
          Delete this game…
        </ToolButton>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete “${game.name}”?`}
        description={
          <>
            Code <span className="font-pixel text-ink">{game.code}</span> stops working for every phone and the projector. This can&apos;t be undone.
          </>
        }
        confirmLabel="Delete game"
        onConfirm={async () => {
          try {
            await deleteGame(game.id);
            toast.success(`Deleted “${game.name}”`);
            router.replace("/admin");
            router.refresh();
          } catch (err) {
            toast.error(errorMessage(err));
            return false;
          }
        }}
      />
    </aside>
  );
}
