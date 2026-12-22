import { cn } from "cn";
import { useState, type ReactNode } from "react";
import { Button } from "../ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import { SearchField } from "../ui/search-field";
import { useInView } from "../ui/use-in-view";

export interface PickerOption {
  value: string;
  label: string;
  hint?: string;
  picture?: ReactNode;
}

/** Lists longer than this get a search field. */
const SEARCH_FROM = 9;

export const AssetImage = ({ path }: { path: string }) => <img src={`/${path}`} alt="" loading="lazy" className="size-full object-contain" />;

/** Mounts its content once seen, because a video thumbnail costs a simulation. */
function Picture({ children, className }: { children: ReactNode; className: string }) {
  const [ref, seen] = useInView<HTMLSpanElement>();
  return (
    <span ref={ref} aria-hidden="true" className={cn("grid shrink-0 place-items-center overflow-hidden rounded-lg", className)}>
      {seen && children}
    </span>
  );
}

/** Button that opens a searchable list of options, each with its picture and name. */
export function OptionPicker({ label, options, value, onChange, layout = "row", placeholder = "Automatic" }: {
  label: string;
  options: readonly PickerOption[];
  value: string | undefined;
  onChange: (value: string) => void;
  /** `tile` puts a tall picture above the name, for video thumbnails. */
  layout?: "row" | "tile";
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const visible = options.filter((option) => `${option.label} ${option.value} ${option.hint ?? ""}`.toLowerCase().includes(needle));
  const selected = options.find((option) => option.value === value);
  const tile = layout === "tile";
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setQuery("");
      }}
    >
      <PopoverTrigger render={<Button variant="outline" aria-label={`${label}: ${selected?.label ?? value ?? placeholder}`} className="h-auto min-h-9 w-full min-w-0 justify-start gap-2 px-2.5 py-1.5 font-normal" />}>
        {selected?.picture && <Picture className={tile ? "h-14 w-8" : "size-6"}>{selected.picture}</Picture>}
        <span className="flex min-w-0 flex-1 flex-col text-left">
          <span className="truncate">{selected?.label ?? value ?? placeholder}</span>
          {tile && selected?.hint && <span className="text-[0.7rem] leading-snug whitespace-normal text-muted-foreground">{selected.hint}</span>}
        </span>
        <span aria-hidden="true" className="text-muted-foreground">⌄</span>
      </PopoverTrigger>
      <PopoverContent align="end" className={cn("max-w-[calc(100vw-2rem)] gap-3 p-3", tile ? "w-[30rem]" : "w-80")}>
        {options.length >= SEARCH_FROM && <SearchField label="Search" value={query} onValueChange={setQuery} />}
        <ul aria-label={label} className={cn("grid max-h-[min(26rem,60dvh)] gap-1.5 overflow-y-auto p-1", tile ? "grid-cols-4" : options.some(({ hint }) => hint) ? "grid-cols-1" : "grid-cols-2")}>
          {visible.map((option) => (
            <li key={option.value} className="min-w-0">
              <button
                type="button"
                title={option.hint ?? option.label}
                aria-pressed={option.value === value}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full min-w-0 cursor-pointer gap-2 rounded-xl border border-transparent p-1.5 text-left text-xs outline-none hover:bg-surface-3 focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-pressed:border-primary/60 aria-pressed:bg-primary/10",
                  tile ? "h-full flex-col" : "items-center",
                )}
              >
                {option.picture && <Picture className={tile ? "aspect-[3/4] w-full bg-surface-1" : "size-8"}>{option.picture}</Picture>}
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("font-medium", tile ? "leading-tight" : "truncate")}>{option.label}</span>
                  {!tile && option.hint && <span className="truncate text-[0.7rem] text-muted-foreground">{option.hint}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Nothing matches.</p>}
      </PopoverContent>
    </Popover>
  );
}
