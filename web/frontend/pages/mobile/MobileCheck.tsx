import { localizeApiError } from "@/lib/arabicErrors";
import { track, claimVerdict } from "@/lib/analytics";
import { useState, useEffect } from "react";
import { MobileLayout } from "@/components/mobile/MobileLayout";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import loadingSpinner from "@/assets/loading-spinner.png";
import AnalyzingLoader from "@/components/AnalyzingLoader";
import { supabase } from "@/integrations/supabase/client";
import { checkTags } from "@/lib/checkConfig";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { FlagReportDialog } from "@/components/FlagReportDialog";
import { VerificationPanel } from "@/components/verification/VerificationPanel";
import TextHunchControl, { TextHunch } from "@/components/TextHunchControl";


// Simple math captcha generator
const generateCaptcha = () => {
  const num1 = Math.floor(Math.random() * 10) + 1;
  const num2 = Math.floor(Math.random() * 10) + 1;
  return {
    question: `${num1} + ${num2} = ?`,
    answer: num1 + num2
  };
};
const CAPTCHA_THRESHOLD = 5;
const MobileCheck = () => {
  const [text, setText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [result, setResult] = useState<"in-game" | "offside" | "caution" | "out-of-game" | null>(null);
  const [resultMessage, setResultMessage] = useState<string>("");
  const [references, setReferences] = useState<string[]>([]);
  const [showReferences, setShowReferences] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [apiSource, setApiSource] = useState<string>("");
  const [userQuery, setUserQuery] = useState<string>("");
  const [hunch, setHunch] = useState<TextHunch | null>(null);
  const [verdictCode, setVerdictCode] = useState<number | null>(null);
  const {
    toast
  } = useToast();
  const {
    t, language
  } = useLanguage();
  const maxChars = 300;

  // Captcha state
  const [checkCount, setCheckCount] = useState(() => {
    try {
      const stored = window.sessionStorage.getItem("climavar_check_count");
      const parsed = stored ? Number.parseInt(stored, 10) : 0;
      return Number.isFinite(parsed) ? parsed : 0;
    } catch {
      // Embedded previews and strict privacy settings can block web storage.
      return 0;
    }
  });
  const [showCaptcha, setShowCaptcha] = useState(false);
  const [captcha, setCaptcha] = useState(generateCaptcha);
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaError, setCaptchaError] = useState(false);
  const loadingMessages = [t("loadingMessage1"), t("loadingMessage2"), t("loadingMessage3"), t("loadingMessage4")];

  // Save check count to sessionStorage
  useEffect(() => {
    try {
      window.sessionStorage.setItem("climavar_check_count", checkCount.toString());
    } catch {
      // The check remains usable when storage is unavailable.
    }
  }, [checkCount]);
  const handleCaptchaSubmit = () => {
    if (parseInt(captchaInput, 10) === captcha.answer) {
      setShowCaptcha(false);
      setCaptchaInput("");
      setCaptchaError(false);
      setCheckCount(0);
      performCheck();
    } else {
      setCaptchaError(true);
      setCaptcha(generateCaptcha());
      setCaptchaInput("");
    }
  };
  const refreshCaptcha = () => {
    setCaptcha(generateCaptcha());
    setCaptchaInput("");
    setCaptchaError(false);
  };
  const handleCheck = async () => {
    if (!text.trim()) {
      toast({
        title: t("inputRequired"),
        description: t("inputRequiredDesc"),
        variant: "destructive"
      });
      return;
    }
    if (checkCount >= CAPTCHA_THRESHOLD) {
      setShowCaptcha(true);
      return;
    }
    setCheckCount(prev => prev + 1);
    performCheck();
  };
  const performCheck = async () => {
    setIsAnalyzing(true);
    setLoadingMessageIndex(0);
    setUserQuery(text);
    const startTime = Date.now();
    const messageInterval = setInterval(() => {
      setLoadingMessageIndex(prev => {
        if (prev < 3) {
          return prev + 1;
        }
        return prev;
      });
    }, 2000);
    try {
      track("claim_check_submitted", { source: "mobile" });
      const {
        data,
        error
      } = await supabase.functions.invoke("check-misclassification", {
        body: {
          text,
          language,
          ...(hunch ? { hunch } : {}),
          ...checkTags("web")
        }
      });
      if (error) {
        clearInterval(messageInterval);
        let errMsg = "Failed to analyze the text. Please try again.";
        try {
          if (error.message && typeof error.message === "string") {
            errMsg = error.message;
          }
          if (error.context) {
            if (typeof error.context === "object" && error.context.error) {
              errMsg = error.context.error;
            } else if (error.context.json && typeof error.context.json === "function") {
              const contextData = await error.context.json();
              errMsg = contextData.error || contextData.message || errMsg;
            } else if (error.context.text && typeof error.context.text === "function") {
              const textData = await error.context.text();
              try {
                const parsed = JSON.parse(textData);
                errMsg = parsed.error || parsed.message || textData || errMsg;
              } catch {
                errMsg = textData || errMsg;
              }
            }
          }
        } catch (parseError) {
          console.log("Error parsing edge function error:", parseError);
        }
        const lower = errMsg.toLowerCase();
        if (lower.includes("rate_limit") || lower.includes("daily limit") || errMsg === "rate_limit_exceeded") {
          setIsAnalyzing(false);
          setLoadingMessageIndex(0);
          toast({
            title: t("rateLimitTitle") || "Daily Limit Reached",
            description: t("rateLimitDesc") || "You've reached the daily limit of 20 checks. Please try again tomorrow.",
            variant: "destructive"
          });
          return;
        }
        if (lower.includes("climate") && (lower.includes("related") || lower.includes("keyword"))) {
          setResult("out-of-game");
          setResultMessage(localizeApiError(errMsg, language));
          setIsAnalyzing(false);
          setLoadingMessageIndex(0);
          return;
        }
        if (lower.includes("unsupported") || lower.includes("language") || lower.includes("translation")) {
          setResult("out-of-game");
          setResultMessage(localizeApiError(errMsg, language));
          setIsAnalyzing(false);
          setLoadingMessageIndex(0);
          return;
        }
        console.error("Text check failed:", errMsg);
        setIsAnalyzing(false);
        setLoadingMessageIndex(0);
        toast({
          title: t("analysisFailed"),
          description: t("analysisFailedFriendly"),
          variant: "destructive"
        });
        return;
      }
      const elapsedTime = Date.now() - startTime;
      const remainingTime = Math.max(0, 8000 - elapsedTime);
      if (remainingTime > 0) {
        await new Promise(resolve => setTimeout(resolve, remainingTime));
      }
      clearInterval(messageInterval);
      if (data && data.out_of_scope) {
        setResult("out-of-game");
        setResultMessage(localizeApiError(data.error || "", language));
      } else if (data && typeof data.misinformation !== "undefined") {
        const verdictMap: Record<number, "in-game" | "offside" | "caution" | "out-of-game"> = { 0: "in-game", 1: "offside", 2: "caution" };
        setResult(verdictMap[data.misinformation] ?? "out-of-game");
        setVerdictCode(typeof data.misinformation === "number" ? data.misinformation : null);
        track("claim_check", { language, verdict: claimVerdict(data.misinformation), entry_point: "web" });
        setResultMessage(data.llm_response || "");
        setReferences(data.references || []);
        setApiSource(data.source || "");
        setDegraded(data.degraded === true || (typeof data.source === "string" && data.source.trim().toLowerCase() === "backup"));
      } else {
        toast({
          title: t("unexpectedResponse"),
          description: t("unexpectedResponseDesc"),
          variant: "destructive"
        });
      }
    } catch (e) {
      clearInterval(messageInterval);
      console.error("check-misclassification invocation error:", e);
      setIsAnalyzing(false);
      setLoadingMessageIndex(0);
      toast({
        title: t("analysisFailed"),
        description: t("unexpectedResponseDesc"),
        variant: "destructive"
      });
    } finally {
      setIsAnalyzing(false);
      setLoadingMessageIndex(0);
    }
  };
  const resetCheck = () => {
    setResult(null);
    setResultMessage("");
    setReferences([]);
    setShowReferences(false);
    setUserQuery("");
    setText("");
    setApiSource("");
    setDegraded(false);
    setHunch(null);
    setVerdictCode(null);
  };
  const extractVerdictTitle = (message: string): string => {
    const exclamationIndex = message.indexOf("!");
    if (exclamationIndex > 0 && exclamationIndex <= 30) {
      return message.substring(0, exclamationIndex).trim();
    }
    return "";
  };

  const getResultContent = () => {
    const apiTitle = extractVerdictTitle(resultMessage);
    const bgMap: Record<string, string> = {
      "in-game": "bg-gradient-to-br from-[#C6DBEF] to-[#D8FCE1] dark:from-[#1a3a2a] dark:to-[#1a3040]",
      "offside": "bg-gradient-to-br from-[#FFD6C1] to-[#FE8F6E] dark:from-[#4a1a1a] dark:to-[#6a2a1a]",
      "caution": "bg-gradient-to-br from-[#FFF3CD] to-[#FFD966] dark:from-[#3a3010] dark:to-[#4a3a10]",
      "out-of-game": "bg-gradient-to-br from-[#F5F5F5] to-[#DADADA] dark:from-[#2a2a30] dark:to-[#1e1e24]",
    };
    if (!result) return null;
    return {
      bg: bgMap[result] || bgMap["out-of-game"],
      title: apiTitle,
      subtitle: result === "caution" ? t("cautionSubtitle") || "Take care — this needs context" : undefined,
      backupWarning: apiSource === "backup" ? t("backupWarning") : undefined,
      sourceUnverified: degraded ? t("sourceUnverified") : undefined,
      description: resultMessage,
    };
  };
  const resultContent = getResultContent();
  return <MobileLayout>
      <div className="flex flex-col items-center pt-4">
        {/* Title - using same text as webview */}
        <h2 className="font-fractul text-lg font-bold font-fractul text-[hsl(var(--climavar-navy))] text-center mb-6 px-4">
          {t("readSomething")}
        </h2>

        {/* Main Card */}
        <div className="w-full bg-white rounded-3xl shadow-lg p-5">
          {!result && !isAnalyzing && !showCaptcha && <>
              <header className="mb-4">
                <h3 className="font-fractul text-lg font-bold tracking-wide text-[hsl(var(--climavar-navy))]">
                  {t("textCheckHeading")}
                </h3>
                <p className="text-sm text-muted-foreground">{t("textCheckSubtitle")}</p>
              </header>
              <div className="relative">

                <p className="text-[#67A5D0] text-sm mb-2">
                  {t("dropItHere")}
                </p>
                <p className="text-[#67A5D0] text-xs mb-3">
                  {t("weWillReview")}
                </p>
                <Textarea dir="auto" placeholder="" value={text} onChange={e => {
              if (e.target.value.length <= maxChars) {
                setText(e.target.value);
              }
            }} maxLength={maxChars} className="border-none bg-transparent min-h-[200px] text-[hsl(var(--climavar-navy))] placeholder:text-[#67A5D0] focus-visible:ring-0 focus-visible:ring-offset-0 px-0 resize-none text-base" />
                <div dir="ltr" className="absolute bottom-2 end-0 text-[#67A5D0] text-sm">
                  {text.length}/{maxChars}
                 </div>
              </div>
              <div className="mt-4">
                <TextHunchControl
                  value={hunch}
                  onChange={setHunch}
                  labels={{
                    label: t("hunchLabel"),
                    probablyTrue: t("hunchTrue"),
                    notSure: t("hunchNotSure"),
                    probablyFalse: t("hunchFalse"),
                    skip: t("hunchSkip"),
                  }}
                />
              </div>
            </>}

          {showCaptcha && !isAnalyzing && !result && <div className="text-center py-6">
              <h3 className="font-fractul text-lg font-semibold text-[hsl(var(--climavar-navy))] mb-2">
                {t("captchaTitle") || "Verification Required"}
              </h3>
              <p className="text-sm text-[hsl(var(--climavar-navy))]/70 mb-4">
                {t("captchaDescription") || "Please solve this simple math problem to continue."}
              </p>
              
              <div className="flex flex-col items-center gap-3">
                <div className="flex items-center gap-3">
                  <span className="text-2xl font-bold text-[hsl(var(--climavar-navy))]">
                    {captcha.question}
                  </span>
                  <Button variant="ghost" size="icon" onClick={refreshCaptcha} aria-label={t("refreshCaptcha")} title={t("refreshCaptcha")} className="text-[hsl(var(--climavar-navy))]">
                    <RefreshCw className="h-4 w-4" />
                  </Button>
                </div>
                
                <Input type="number" value={captchaInput} onChange={e => setCaptchaInput(e.target.value)} onKeyDown={e => e.key === "Enter" && handleCaptchaSubmit()} placeholder={t("captchaPlaceholder") || "Your answer"} className="w-32 text-center text-lg" />
                
                {captchaError && <p className="text-sm text-[hsl(var(--climavar-red))]">
                    {t("captchaError") || "Incorrect answer. Please try again."}
                  </p>}
                
                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => {
                setShowCaptcha(false);
                setCaptchaInput("");
                setCaptchaError(false);
              }} className="border-[hsl(var(--climavar-navy))] text-[hsl(var(--climavar-navy))]">
                    {t("cancel") || "Cancel"}
                  </Button>
                  <Button onClick={handleCaptchaSubmit} disabled={!captchaInput} className="bg-[hsl(var(--climavar-red))] hover:bg-[hsl(351,74%,44%)] text-white">
                    {t("verify") || "Verify"}
                  </Button>
                </div>
              </div>
            </div>}

          {isAnalyzing && <div className="py-2">
              <AnalyzingLoader />
            </div>}

          {result && resultContent && <div className="-m-5 rounded-3xl overflow-hidden">
              <div className="flex items-center justify-center bg-white/90 dark:bg-white/10 p-4">
                <p className="text-sm font-medium text-[hsl(var(--climavar-navy))] dark:text-white/90 italic text-center">{userQuery}</p>
              </div>
              <div className={`${resultContent.bg} p-6 text-center`}>
                <h3 className="font-fractul text-lg font-semibold text-[hsl(var(--climavar-navy))] dark:text-white/80 mb-2">{t("finalDecision")}</h3>
                {resultContent.title && <h2 dir="auto" className="font-fractul text-2xl font-bold text-[hsl(var(--climavar-navy))] dark:text-white mb-2">{resultContent.title}</h2>}
                {resultContent.subtitle && <p className="text-sm italic text-[hsl(var(--climavar-navy))]/80 dark:text-white/70 mb-4">{resultContent.subtitle}</p>}
                <p dir="auto" className="text-sm text-[hsl(var(--climavar-navy))] dark:text-white/90 whitespace-pre-line [unicode-bidi:plaintext] mb-4">
                  {resultContent.description}
                </p>
                {resultContent.sourceUnverified && <p role="status" className="text-xs font-semibold text-amber-700 dark:text-amber-400 mb-3">{resultContent.sourceUnverified}</p>}
                  {resultContent.backupWarning && <p className="text-xs italic text-amber-600 dark:text-amber-400 mb-4">{resultContent.backupWarning}</p>}
                  {hunch && hunch !== "skipped" && verdictCode !== null && result !== "out-of-game" && (
                    <p className="text-xs text-[hsl(var(--climavar-navy))]/70 dark:text-white/60 mb-4">
                      {t("hunchComparison")
                        .replace("{hunch}", t(hunch === "probably_true" ? "hunchTrue" : hunch === "not_sure" ? "hunchNotSure" : "hunchFalse"))
                        .replace("{verdict}", t(`hunchCall${verdictCode}`))}
                    </p>
                  )}

                {showReferences && references.length > 0 && <div className="mb-4 p-3 bg-white/50 rounded-lg text-start">
                    <h4 className="font-semibold text-[hsl(var(--climavar-navy))] mb-2 text-sm">{t("references")}</h4>
                    <ul className="space-y-2">
                      {references.map((ref, index) => {
                  const urlMatch = ref.match(/(https?:\/\/[^\s]+)/);
                  const url = urlMatch ? urlMatch[1] : null;
                  const refText = ref.replace(url || "", "").trim();
                  return <li key={index} className="text-xs text-[hsl(var(--climavar-navy))]">
                            {refText}
                            {url && <a href={url} target="_blank" rel="noopener noreferrer" className="ml-2 text-[hsl(var(--climavar-red))] hover:underline">
                                {t("viewSource")}
                              </a>}
                          </li>;
                })}
                    </ul>
                  </div>}

                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <Button onClick={resetCheck} className="bg-[hsl(var(--climavar-red))] hover:bg-[hsl(351,74%,44%)] text-white rounded-full px-6 text-sm">
                      {t("checkOtherText")}
                    </Button>
                    
                    <FlagReportDialog userText={userQuery} resultType={result} llmResponse={resultMessage} references={references} misclassification={result === "offside" ? 1 : result === "in-game" ? 0 : result === "caution" ? 2 : null} />
                  </div>
                </div>
              </div>
            </div>}
        </div>

        {/* Check Button - Outside card */}
        {!result && !isAnalyzing && !showCaptcha && <>
            <Button onClick={handleCheck} className="mt-6 bg-[hsl(var(--climavar-navy))] hover:bg-[hsl(var(--climavar-navy))]/90 dark:bg-[hsl(var(--climavar-cyan))] dark:hover:bg-[hsl(var(--climavar-cyan))]/85 dark:text-[hsl(224,30%,8%)] text-white py-4 px-8 rounded-full font-medium text-base w-full max-w-xs" disabled={!text.trim() || text.trim().length < 10}>
              {t("clickToCheck")}
            </Button>
          </>}

        <VerificationPanel className="mt-6" />
      </div>
    </MobileLayout>;
};
export default MobileCheck;