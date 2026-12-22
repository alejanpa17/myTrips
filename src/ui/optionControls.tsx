import type { ReactNode } from "react";
import { changeOptions, useStore } from "@/state/store";
import type { Options } from "@/state/config";

export function Slider({
  label,
  value,
  set,
  max = 1,
  min = 0,
  step = 0.05,
}: {
  label: string;
  value: number;
  set: (n: number) => void;
  max?: number;
  min?: number;
  step?: number;
}) {
  return (
    <label className="slider">
      <span className="row">
        {label}
        <span>{Number(value.toFixed(2))}</span>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(+e.target.value)}
      />
    </label>
  );
}
export function Toggle({
  children,
  value,
  set,
}: {
  children: ReactNode;
  value: boolean;
  set: (n: boolean) => void;
}) {
  return (
    <label className="toggle row">
      {children}
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => set(e.target.checked)}
      />
    </label>
  );
}

export function useOption<K extends keyof Options>(field: K) {
  return useStore((s) => s.trip.options[field]);
}

export function tune(patch: Partial<Options["theme"]>) {
  const { theme } = useStore.getState().trip.options;
  changeOptions({ theme: { ...theme, ...patch } });
}
