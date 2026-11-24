import { AlertTriangle, CheckCircle2, HelpCircle, Loader2, ScanSearch, ShieldAlert, ShieldQuestion } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatScore, type DetectionResult, type Verdict } from "@/lib/deepfake/types";
import { getMediaCheckCopy } from "@/lib/deepfake/i18n";
import { useLanguage } from "@/contexts/LanguageContext";

const STYLES: Record<Verdict, string> = {
  authentic: "bg-emerald-100 text-emerald-900 border-emerald-300",
  uncertain: "bg-muted text-muted-foreground border-border",
  suspect: "bg-amber-100 text-amber-900 border-amber-300",
  manipulated: "bg-red-100 text-red-900 border-red-300",
  unavailable: "bg-muted text-muted-foreground border-border",
};

const ICONS: Record<Verdict, typeof CheckCircle2> = {
  authentic: ScanSearch,
  uncertain: HelpCircle,
  suspect: AlertTriangle,
  manipulated: ShieldAlert,
  unavailable: ShieldQuestion,
};

interface VerdictBadgeProps {
  result?: DetectionResult | null;
  /** Force the neutral unavailable pill (request failed, or simulated result). */
  unavailable?: boolean;
  loading?: boolean;
  showScore?: boolean;
  className?: string;
}

const pill = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold backdrop-blur";

/** Compact pill suitable for overlaying on media thumbnails. */
export const VerdictBadge = ({
  result,
  unavailable = false,
  loading = false,
  showScore = true,
  className,
}: VerdictBadgeProps) => {
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);

  if (loading) {
    return (
      <span className={cn(pill, "border-border bg-background/90 text-muted-foreground", className)}>
        <Loader2 className="h-3 w-3 animate-spin" />
        {copy.checking}
      </span>
    );
  }

  const isUnavailable = unavailable || !result || result.simulated;
  const verdict: Verdict = isUnavailable ? "unavailable" : result!.verdict;
  const Icon = ICONS[verdict];

  return (
    <span className={cn(pill, STYLES[verdict], className)}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {isUnavailable ? copy.detectorUnavailable : copy.verdicts[verdict].title}
      {!isUnavailable && showScore && (
        <span className="opacity-70">
          · {formatScore(result!.score)} {copy.syntheticSuffix}
        </span>
      )}
    </span>
  );
};

export default VerdictBadge;
