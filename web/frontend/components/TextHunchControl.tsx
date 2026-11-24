// Optional "Your hunch?" question for the text check. The answer is stored
// with the check so we can measure how often the referee's call surprises
// people. Ignoring the control records nothing; Skip records 'skipped'.

export type TextHunch = "probably_true" | "not_sure" | "probably_false" | "skipped";

export interface TextHunchLabels {
  label: string;
  probablyTrue: string;
  notSure: string;
  probablyFalse: string;
  skip: string;
}

interface Props {
  value: TextHunch | null;
  onChange: (v: TextHunch | null) => void;
  labels: TextHunchLabels;
}

const TextHunchControl = ({ value, onChange, labels }: Props) => {
  const chip = (active: boolean) =>
    `px-3 py-1.5 rounded-full border text-xs font-medium transition-colors ${
      active
        ? "bg-primary text-primary-foreground border-primary"
        : "bg-background text-muted-foreground border-border hover:border-primary/50"
    }`;
  const pick = (v: TextHunch) => onChange(value === v ? null : v);

  return (
    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{labels.label}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={chip(value === "probably_true")} onClick={() => pick("probably_true")}>
          {labels.probablyTrue}
        </button>
        <button type="button" className={chip(value === "not_sure")} onClick={() => pick("not_sure")}>
          {labels.notSure}
        </button>
        <button type="button" className={chip(value === "probably_false")} onClick={() => pick("probably_false")}>
          {labels.probablyFalse}
        </button>
        <button
          type="button"
          className={`ms-auto text-xs underline-offset-2 hover:underline ${
            value === "skipped" ? "text-foreground font-medium" : "text-muted-foreground"
          }`}
          onClick={() => pick("skipped")}
        >
          {labels.skip}
        </button>
      </div>
    </div>
  );
};

/** One short line comparing the visitor's hunch with the verdict. */
export function hunchComparisonLine(
  template: string,
  hunch: TextHunch,
  hunchText: string,
  verdictText: string,
): string | null {
  if (hunch === "skipped") return null;
  return template.replace("{hunch}", hunchText).replace("{verdict}", verdictText);
}

export default TextHunchControl;
