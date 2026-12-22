import { z } from "zod";

/** One pickable value of a parameter, as an editor shows it. */
export interface ChoiceOption<TValue extends string = string> {
  value: TValue;
  label: string;
  /** Picture, relative to `assets/`. */
  image?: string;
}

/**
 * Parameter picked from a list by name and picture instead of typed. Use it
 * for every closed set of values: the Studio draws the picker from it, and an
 * unknown value fails validation with the list of accepted ones.
 */
export const choice = <const TValue extends string>(options: readonly ChoiceOption<TValue>[]) =>
  z.enum(options.map(({ value }) => value) as [TValue, ...TValue[]]).meta({ options });
