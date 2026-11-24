import { useLanguage } from "@/contexts/LanguageContext";
import climateGptLogo from "@/assets/climategpt-logo.png";
import { ArrowRight } from "lucide-react";

interface HowItWorksProps {
  compact?: boolean;
}

const HowItWorks = ({ compact = false }: HowItWorksProps) => {
  const { t } = useLanguage();

  return (
    <div className={compact ? "w-full px-2" : "w-full max-w-5xl mx-auto px-4"}>
      <h2
        className={`font-fractul font-bold text-[hsl(var(--climavar-navy))] text-center ${
          compact ? "text-lg mb-10" : "text-2xl md:text-3xl mb-16"
        }`}
      >
        {t("howItWorksTitle")}
      </h2>

      {/* Flow diagram */}
      <div className={`flex items-center justify-center ${compact ? "gap-1" : "gap-2 md:gap-3"}`}>
        {/* Step 1: Input */}
        <div
          className={`flex flex-col items-center justify-center text-center rounded-xl bg-[hsl(var(--climavar-navy))]/5 border-2 border-[hsl(var(--climavar-navy))]/20 ${
            compact ? "p-3 min-w-[70px]" : "p-5 min-w-[120px] md:min-w-[150px]"
          }`}
        >
          <p className={`text-[hsl(var(--climavar-navy))]/60 ${compact ? "text-[10px]" : "text-xs"}`}>
            {t("howStep1Desc")}
          </p>
          <p className={`font-bold text-[hsl(var(--climavar-navy))] ${compact ? "text-xs mt-0.5" : "text-sm mt-1"}`}>
            {t("howStep1Label")}
          </p>
        </div>

        {/* Arrow */}
        <ArrowRight
          className={`text-[hsl(var(--climavar-navy))]/40 shrink-0 ${compact ? "h-4 w-4" : "h-5 w-5"}`}
          strokeWidth={2.5}
        />

        {/* Step 2: Detect — ClimateGPT */}
        <div
          className={`flex flex-col items-center justify-center text-center rounded-xl bg-[hsl(var(--climavar-navy))]/10 border-2 border-[hsl(var(--climavar-navy))]/40 ${
            compact ? "p-3 min-w-[80px]" : "p-5 min-w-[140px] md:min-w-[170px]"
          }`}
        >
          <p className={`font-bold tracking-wide text-[hsl(var(--climavar-navy))] ${compact ? "text-xs" : "text-sm"}`}>
            {t("howStep2Action")}
          </p>
          <img
            src={climateGptLogo}
            alt="ClimateGPT"
            className={`mt-1.5 ${compact ? "h-4" : "h-5"}`}
          />
          <p className={`text-[hsl(var(--climavar-navy))]/50 mt-1 ${compact ? "text-[9px]" : "text-[11px]"}`}>
            {t("climateGptDesc")}
          </p>
        </div>

        {/* Arrow — double */}
        <div className="flex items-center shrink-0">
          <ArrowRight
            className={`text-[hsl(var(--climavar-navy))]/40 ${compact ? "h-4 w-4" : "h-5 w-5"}`}
            strokeWidth={2.5}
          />
          <ArrowRight
            className={`text-[hsl(var(--climavar-navy))]/40 -ml-2.5 ${compact ? "h-4 w-4" : "h-5 w-5"}`}
            strokeWidth={2.5}
          />
        </div>

        {/* Step 3: Explain — LLM */}
        <div
          className={`flex flex-col items-center justify-center text-center rounded-xl border-2 border-dashed border-[hsl(var(--climavar-navy))]/30 bg-[hsl(var(--climavar-navy))]/5 ${
            compact ? "p-3 min-w-[80px]" : "p-5 min-w-[140px] md:min-w-[170px]"
          }`}
        >
          <p className={`font-bold tracking-wide text-[hsl(var(--climavar-navy))] ${compact ? "text-xs" : "text-sm"}`}>
            {t("howStep3Action")}
          </p>
          <p className={`font-semibold text-[hsl(var(--climavar-navy))]/70 mt-1 ${compact ? "text-[10px]" : "text-xs"}`}>
            LLM
          </p>
          <p className={`text-[hsl(var(--climavar-navy))]/50 mt-1 ${compact ? "text-[9px]" : "text-[11px]"}`}>
            {t("llmDesc")}
          </p>
        </div>

        {/* Arrow */}
        <ArrowRight
          className={`text-[hsl(var(--climavar-navy))]/40 shrink-0 ${compact ? "h-4 w-4" : "h-5 w-5"}`}
          strokeWidth={2.5}
        />

        {/* Step 4: Output */}
        <div
          className={`flex flex-col items-center justify-center text-center rounded-xl bg-[hsl(var(--climavar-navy))] text-white ${
            compact ? "p-3 min-w-[70px]" : "p-5 min-w-[120px] md:min-w-[150px]"
          }`}
        >
          <p className={`font-medium ${compact ? "text-[10px]" : "text-xs"}`}>
            {t("howStep4Desc")}
          </p>
          <p className={`font-bold ${compact ? "text-xs mt-0.5" : "text-sm mt-1"}`}>
            {t("howStep4Label")}
          </p>
        </div>
      </div>

      {/* Award & Link */}
      <p className={`text-center ${compact ? "mt-4 mb-2 text-xs" : "mt-8 mb-3 text-sm"} text-[hsl(var(--climavar-navy))]/60`}>
        {t("webbyPrefix")}
        <a
          href="https://winners.webbyawards.com/winners/ai/ai-experiences-applications/energy-sustainability?years=0&sort=0"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[hsl(var(--climavar-red))] hover:underline font-medium"
        >
          {t("webbyLinkText")}
        </a>
        {t("webbySuffix")}
      </p>
      <p className={`text-center font-bold ${compact ? "mb-12 text-xs" : "mb-20 text-sm"} text-[hsl(var(--climavar-navy))]/60`}>
        {t("learnMoreClimateGpt")}{" "}
        <a
          href="https://climategpt.ai/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[hsl(var(--climavar-red))] hover:underline font-medium"
        >
          {t("cardsLinkText")}
        </a>
      </p>
    </div>
  );
};

export default HowItWorks;
