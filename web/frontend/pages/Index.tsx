import { localizeApiError } from "@/lib/arabicErrors";
import { track, claimVerdict } from "@/lib/analytics";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Navigation } from "@/components/Navigation";
import { Footer } from "@/components/Footer";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { ArrowRight, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { SiApple, SiGoogleplay } from "@icons-pack/react-simple-icons";
import loadingSpinner from "@/assets/loading-spinner.png";
import AnalyzingLoader from "@/components/AnalyzingLoader";
import { supabase } from "@/integrations/supabase/client";
import { checkTags } from "@/lib/checkConfig";
import { useToast } from "@/hooks/use-toast";

import { useLanguage } from "@/contexts/LanguageContext";
import { FlagReportDialog } from "@/components/FlagReportDialog";
import TextHunchControl, { TextHunch } from "@/components/TextHunchControl";
import { VerificationPanel } from "@/components/verification/VerificationPanel";
import HowItWorks from "@/components/HowItWorks";
import { SEO } from "@/components/SEO";
import { Helmet } from "react-helmet-async";
import ncitLogo from "@/assets/ncit_logo.png";
import c3dsLogo from "@/assets/c3ds.png";
import farrouphilaLogo from "@/assets/farrouphila.png";
import rsBrazilLogo from "@/assets/rsBrazil.png";
import climateBasecampLogo from "@/assets/climateBasecamp.png";
import falaLogo from "@/assets/fala.png";
import ufrgsLogo from "@/assets/ufrgs.png";
import climategptLogo from "@/assets/climategpt-logo.png";
import ufpelLogo from "@/assets/ufpel.png";

// Simple math captcha generator
const generateCaptcha = () => {
  const num1 = Math.floor(Math.random() * 10) + 1;
  const num2 = Math.floor(Math.random() * 10) + 1;
  return { question: `${num1} + ${num2} = ?`, answer: num1 + num2 };
};

const CAPTCHA_THRESHOLD = 5;

const Index = () => {
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  
  // Redirect mobile users to /app
  useEffect(() => {
    if (isMobile) {
      navigate({ pathname: "/app", search: window.location.search, hash: window.location.hash }, { replace: true });
    }
  }, [isMobile, navigate]);
  const [text, setText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [result, setResult] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string>("");
  const [references, setReferences] = useState<string[]>([]);
  const [showReferences, setShowReferences] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [apiSource, setApiSource] = useState<string>("");
  const [userQuery, setUserQuery] = useState<string>("");
  const [hunch, setHunch] = useState<TextHunch | null>(null);
  const [verdictCode, setVerdictCode] = useState<number | null>(null);
  const { toast } = useToast();
  const { t, language } = useLanguage();
  const maxChars = 300;

  // Captcha state
  const [checkCount, setCheckCount] = useState(() => {
    const stored = sessionStorage.getItem("climavar_check_count");
    return stored ? parseInt(stored, 10) : 0;
  });
  const [showCaptcha, setShowCaptcha] = useState(false);
  const [captcha, setCaptcha] = useState(generateCaptcha);
  const [captchaInput, setCaptchaInput] = useState("");
  const [captchaError, setCaptchaError] = useState(false);

  const loadingMessages = [t("loadingMessage1"), t("loadingMessage2"), t("loadingMessage3"), t("loadingMessage4")];

  // Save check count to sessionStorage
  useEffect(() => {
    sessionStorage.setItem("climavar_check_count", checkCount.toString());
  }, [checkCount]);

  const handleCaptchaSubmit = () => {
    if (parseInt(captchaInput, 10) === captcha.answer) {
      setShowCaptcha(false);
      setCaptchaInput("");
      setCaptchaError(false);
      // Reset count after successful captcha
      setCheckCount(0);
      // Proceed with the check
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
        variant: "destructive",
      });
      return;
    }

    // Check if captcha is needed
    if (checkCount >= CAPTCHA_THRESHOLD) {
      setShowCaptcha(true);
      return;
    }

    // Increment check count
    setCheckCount((prev) => prev + 1);
    performCheck();
  };

  const performCheck = async () => {
    setIsAnalyzing(true);
    setLoadingMessageIndex(0);
    setUserQuery(text); // Store the user's query

    const startTime = Date.now();

    // Cycle through loading messages every 2 seconds
    const messageInterval = setInterval(() => {
      setLoadingMessageIndex((prev) => {
        // Stop at the last message (index 3)
        if (prev < 3) {
          return prev + 1;
        }
        return prev;
      });
    }, 2000);

    try {
      track("claim_check_submitted", { source: "web", language });
      const { data, error } = await supabase.functions.invoke("check-misclassification", {
        body: { text, language, ...(hunch ? { hunch } : {}), ...checkTags("web") },
      });

      // Handle non-2xx responses
      if (error) {
        // Immediately stop animation and show error
        clearInterval(messageInterval);
        console.log("Edge function error:", error);
        let errMsg = "Failed to analyze the text. Please try again.";

        // Try multiple ways to extract the error message
        try {
          // Method 1: Check if error.message already has the info
          if (error.message && typeof error.message === "string") {
            errMsg = error.message;
          }

          // Method 2: Try to get from context
          if (error.context) {
            // context might be a Response object or already parsed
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

        console.log("Extracted error message:", errMsg);

        const lower = errMsg.toLowerCase();

        // Check for rate limit exceeded
        if (lower.includes("rate_limit") || lower.includes("daily limit") || errMsg === "rate_limit_exceeded") {
          setIsAnalyzing(false);
          setLoadingMessageIndex(0);
          toast({
            title: t("rateLimitTitle") || "Daily Limit Reached",
            description: t("rateLimitDesc") || "You've reached the daily limit of 20 checks. Please try again tomorrow.",
            variant: "destructive",
          });
          return;
        }

        // Check for specific error types - show "out-of-game" immediately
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

        // Generic error - friendly toast; exact error only in the console
        console.error("Text check failed:", errMsg);
        setIsAnalyzing(false);
        setLoadingMessageIndex(0);
        toast({
          title: t("analysisFailed"),
          description: t("analysisFailedFriendly"),
          variant: "destructive",
        });
        return;
      }

      // Success path - ensure minimum 8 seconds
      const elapsedTime = Date.now() - startTime;
      const remainingTime = Math.max(0, 8000 - elapsedTime);

      // Wait for remaining time if needed
      if (remainingTime > 0) {
        await new Promise((resolve) => setTimeout(resolve, remainingTime));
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
          variant: "destructive",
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
        variant: "destructive",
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
    setApiSource("");
    setDegraded(false);
    setUserQuery("");
    setText("");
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

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: "#F5F5F5" }}>
      <SEO
        title="ClimaVAR — Your Climate Referee"
        description="Combat climate misinformation with science-based AI fact-checking. Submit a climate claim and get an instant, evidence-backed verdict."
        path="/"
      />
      <Helmet>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@graph": [
            {
              "@type": "Organization",
              "name": "ClimaVAR",
              "url": "https://climavar.com",
              "logo": "https://climavar.com/icon_climavar_red.png",
              "email": "M.Oliveira-Jr@exeter.ac.uk",
              "parentOrganization": {
                "@type": "Organization",
                "name": "Nature & Climate Impact Team, University of Exeter",
                "url": "https://greenfutures.exeter.ac.uk/ncit/"
              },
              "address": {
                "@type": "PostalAddress",
                "streetAddress": "Hope Hall, University of Exeter, Prince of Wales Rd",
                "addressLocality": "Exeter",
                "postalCode": "EX4 4PL",
                "addressCountry": "GB"
              }
            },
            {
              "@type": "WebSite",
              "name": "ClimaVAR",
              "url": "https://climavar.com"
            }
          ]
        })}</script>
      </Helmet>

      <div
        className="relative dark:bg-background"
        style={{
          backgroundImage: "url(/main_background.svg)",
          backgroundColor: "#F5F5F5",
          backgroundSize: "100% auto",
          backgroundPosition: "top center",
          backgroundRepeat: "no-repeat",
        }}
      >
        {/* Dark mode overlay to dim the light background image */}
        <div className="absolute inset-0 bg-transparent dark:bg-background/90 pointer-events-none" />
        <Navigation />

        <main className="relative container mx-auto px-4 sm:px-6 pt-24 md:pt-32 pb-16 md:pb-24">
          <div className="max-w-2xl mx-auto text-center mb-4 md:mb-6">
            <div className="flex items-center justify-center mb-8 md:mb-12">
              <img src="/logo.svg" alt="ClimaVAR" width="320" height="160" fetchPriority="high" decoding="async" className="h-24 sm:h-28 md:h-32 lg:h-40 w-auto dark:hidden" />
              <img src="/logo-dark.svg" alt="ClimaVAR" width="320" height="160" fetchPriority="high" decoding="async" className="h-24 sm:h-28 md:h-32 lg:h-40 w-auto hidden dark:block" />
            </div>

            <p className="text-base md:text-lg text-[hsl(var(--climavar-navy))] mb-3 md:mb-4 px-4">
              {t("readSomething")}
            </p>
            <h2 className="text-xl sm:text-2xl font-bold font-fractul text-[hsl(var(--climavar-navy))] px-4">
              {t("ourReferee")}
            </h2>
          </div>

          <Card className="max-w-2xl mx-auto p-6 md:p-8 bg-card/90 backdrop-blur-sm border-none shadow-xl rounded-[32px] md:rounded-[40px] outline outline-2 outline-offset-[-1px] outline-border">
            {!result && !isAnalyzing && !showCaptcha && (
              <>
                <header className="mb-4">
                  <h2 className="font-fractul text-lg font-bold tracking-wide text-[hsl(var(--climavar-navy))]">
                    {t("textCheckHeading")}
                  </h2>
                  <p className="text-sm text-muted-foreground">{t("textCheckSubtitle")}</p>
                </header>

                <div className="relative">

                  <div className="flex justify-between items-start mb-2">
                    <span className="text-[hsl(var(--climavar-navy))]/80 text-sm">
                      {text.length < 10 && text.length > 0
                        ? `${t("minCharsRequired")} (${10 - text.length} ${t("moreNeeded")})`
                        : t("weWillReview")}
                    </span>
                    <span dir="ltr" className="text-[hsl(var(--climavar-navy))]/80 text-sm font-medium whitespace-nowrap ms-4">{text.length}/300</span>
                  </div>
                  <Textarea dir="auto"
                    id="climate-claim-input"
                    placeholder={t("dropItHere")}
                    value={text}
                    onChange={(e) => {
                      if (e.target.value.length <= 300) {
                        setText(e.target.value);
                      }
                    }}
                    maxLength={300}
                    className="border-none bg-transparent min-h-[120px] text-[hsl(var(--climavar-navy))] placeholder:text-[hsl(var(--climavar-navy))]/70 focus-visible:ring-0 focus-visible:ring-offset-0 px-0 resize-none"
                  />
                </div>

                <div className="mb-3">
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

                <div className="flex justify-end">
                  <Button
                    onClick={handleCheck}
                    className="bg-[hsl(var(--climavar-red))] hover:bg-[hsl(351,74%,44%)] dark:bg-[hsl(var(--climavar-cyan))] dark:hover:bg-[hsl(var(--climavar-cyan))]/85 dark:text-[hsl(224,30%,8%)] text-white py-3 px-6 rounded-full font-medium text-sm"
                    disabled={!text.trim() || text.trim().length < 10}
                  >
                    {t("clickToCheck")}
                  </Button>
                </div>
              </>
            )}

            {showCaptcha && !isAnalyzing && !result && (
              <div className="text-center py-8">
                <h3 className="text-lg font-semibold text-[hsl(var(--climavar-navy))] mb-2">
                  {t("captchaTitle") || "Verification Required"}
                </h3>
                <p className="text-sm text-[hsl(var(--climavar-navy))]/70 mb-6">
                  {t("captchaDescription") || "Please solve this simple math problem to continue."}
                </p>
                
                <div className="flex flex-col items-center gap-4">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl font-bold text-[hsl(var(--climavar-navy))]">
                      {captcha.question}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={refreshCaptcha}
                      aria-label={t("refreshCaptcha")}
                      title={t("refreshCaptcha")}
                      className="text-[hsl(var(--climavar-navy))]"
                    >
                      <RefreshCw className="h-4 w-4" />
                    </Button>
                  </div>
                  
                  <Input
                    type="number"
                    value={captchaInput}
                    onChange={(e) => setCaptchaInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleCaptchaSubmit()}
                    placeholder={t("captchaPlaceholder") || "Your answer"}
                    className="w-32 text-center text-lg"
                  />
                  
                  {captchaError && (
                    <p className="text-sm text-[hsl(var(--climavar-red))]">
                      {t("captchaError") || "Incorrect answer. Please try again."}
                    </p>
                  )}
                  
                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      onClick={() => {
                        setShowCaptcha(false);
                        setCaptchaInput("");
                        setCaptchaError(false);
                      }}
                      className="border-[hsl(var(--climavar-navy))] text-[hsl(var(--climavar-navy))]"
                    >
                      {t("cancel") || "Cancel"}
                    </Button>
                    <Button
                      onClick={handleCaptchaSubmit}
                      disabled={!captchaInput}
                      className="bg-[hsl(var(--climavar-red))] hover:bg-[hsl(351,74%,44%)] text-white"
                    >
                      {t("verify") || "Verify"}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {isAnalyzing && (
              <div className="-m-8 p-8">
                <AnalyzingLoader />
              </div>
            )}

            {result && resultContent && (
              <div className="-m-8 rounded-[40px]">
                <div className="flex items-center justify-center bg-white/90 dark:bg-white/10 p-6 rounded-[40px]">
                  <p className="text-base font-medium text-[hsl(var(--climavar-navy))] dark:text-white/90 italic">{userQuery}</p>
                </div>
                <div
                  className={`${resultContent.bg} p-8 rounded-tl-[40px] rounded-bl-[40px] rounded-br-[40px] text-center`}
                >
                  <h3 className="text-xl font-semibold text-[hsl(var(--climavar-navy))] dark:text-white/80 mb-2">{t("finalDecision")}</h3>
                  {resultContent.title && <h2 dir="auto" className="text-3xl font-bold text-[hsl(var(--climavar-navy))] dark:text-white mb-2">{resultContent.title}</h2>}
                  {resultContent.subtitle && <p className="text-base italic text-[hsl(var(--climavar-navy))]/80 dark:text-white/70 mb-4">{resultContent.subtitle}</p>}
                  <p dir="auto" className="text-[hsl(var(--climavar-navy))] dark:text-white/90 whitespace-pre-line [unicode-bidi:plaintext] mb-6">
                    {resultContent.description}
                  </p>
                  {resultContent.sourceUnverified && <p role="status" className="text-sm font-semibold text-amber-700 dark:text-amber-400 mb-3">{resultContent.sourceUnverified}</p>}
                  {resultContent.backupWarning && <p className="text-sm italic text-amber-600 dark:text-amber-400 mb-4">{resultContent.backupWarning}</p>}
                  {hunch && hunch !== "skipped" && verdictCode !== null && result !== "out-of-game" && (
                    <p className="text-sm text-[hsl(var(--climavar-navy))]/70 dark:text-white/60 mb-4">
                      {t("hunchComparison")
                        .replace("{hunch}", t(hunch === "probably_true" ? "hunchTrue" : hunch === "not_sure" ? "hunchNotSure" : "hunchFalse"))
                        .replace("{verdict}", t(`hunchCall${verdictCode}`))}
                    </p>
                  )}

                  {showReferences && references.length > 0 && (
                    <div className="mb-6 p-4 bg-white/50 rounded-lg text-start">
                      <h4 className="font-semibold text-[hsl(var(--climavar-navy))] mb-3">{t("references")}</h4>
                      <ul className="space-y-2">
                        {references.map((ref, index) => {
                          const urlMatch = ref.match(/(https?:\/\/[^\s]+)/);
                          const url = urlMatch ? urlMatch[1] : null;
                          const text = ref.replace(url || "", "").trim();

                          return (
                            <li key={index} className="text-sm text-[hsl(var(--climavar-navy))]">
                              {text}
                              {url && (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="ml-2 text-[hsl(var(--climavar-red))] hover:underline"
                                >
                                  {t("viewSource")}
                                </a>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}

                  <div className="flex gap-3 justify-between flex-wrap">
                    <div className="flex gap-3">
                      <FlagReportDialog
                        userText={userQuery}
                        llmResponse={resultMessage}
                        references={references}
                        misclassification={result === "offside" ? 1 : result === "in-game" ? 0 : result === "caution" ? 2 : null}
                        resultType={result as "in-game" | "offside" | "caution" | "out-of-game"}
                      />
                    </div>
                    <Button
                      onClick={resetCheck}
                      className="bg-[hsl(var(--climavar-navy))] hover:bg-[hsl(237,61%,17%)] text-white text-sm px-4 py-2 h-auto whitespace-nowrap"
                    >
                      {t("checkOtherText")}
                    </Button>
                  </div>
                </div>
              </div>
            )}
</Card>

          <div className="max-w-2xl mx-auto mt-6">
            <VerificationPanel />
          </div>

          <p className="max-w-2xl mx-auto mt-3 text-center text-[11px] text-muted-foreground/60">
            {t("betaNotice")}
          </p>

          {/* Mobile App Download Section */}
          <div className="max-w-2xl mx-auto mt-6">
            <div className="flex flex-wrap items-center justify-center gap-4">
              <a
                href="https://apps.apple.com/au/app/climavar/id6756495946"
                onClick={() => track("store_badge_clicked", { store: "app_store" })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-foreground hover:bg-foreground/80 text-background px-5 py-2.5 rounded-xl transition-colors duration-200 shadow-md hover:shadow-lg"
              >
                <SiApple className="h-6 w-6" />
                <div className="text-start">
                  <div className="text-[10px] leading-tight opacity-80">{t("downloadOn")}</div>
                  <div className="text-sm font-semibold leading-tight">App Store</div>
                </div>
              </a>
              <a
                href="https://play.google.com/store/apps/details?id=ncit.uniexeter.climavar"
                onClick={() => track("store_badge_clicked", { store: "google_play" })}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-foreground hover:bg-foreground/80 text-background px-5 py-2.5 rounded-xl transition-colors duration-200 shadow-md hover:shadow-lg"
              >
                <SiGoogleplay className="h-5 w-5" />
                <div className="text-start">
                  <div className="text-[10px] leading-tight opacity-80">{t("getItOn")}</div>
                  <div className="text-sm font-semibold leading-tight">Google Play</div>
                </div>
              </a>
            </div>
          </div>

          {/* COMMENTED OUT - Coaching Teams and Squad Section
          <div className="max-w-6xl mx-auto mt-8 md:mt-10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12 mb-8 md:mb-12">
              <div className="text-center">
                <h3 className="text-xl md:text-xl font-medium text-[#000066] mb-4 md:mb-6">{t("captain")}</h3>
                <div className="flex flex-wrap gap-4 items-center justify-center">
                  <a href="https://greenfutures.exeter.ac.uk/ncit/" target="_blank" rel="noopener noreferrer">
                    <img
                      src={ncitLogo}
                      alt="NCIT"
                      className="h-16 md:h-20 object-contain hover:opacity-80 transition-opacity dark:brightness-[2] dark:contrast-75"
                    />
                  </a>
                </div>
              </div>

              <div className="text-center">
                <h3 className="text-xl md:text-xl font-medium text-[#000066] mb-4 md:mb-6">{t("backroomStaff")}</h3>
                <div className="flex flex-wrap gap-4 items-center justify-center">
                  <a href="https://c3ds.ex.ac.uk/" target="_blank" rel="noopener noreferrer">
                    <img
                      src={c3dsLogo}
                      alt="C3DS"
                      className="h-16 md:h-20 object-contain hover:opacity-80 transition-opacity"
                    />
                  </a>
                  <img src={farrouphilaLogo} alt="Farrouphila" className="h-16 md:h-20 object-contain" />
                  <img src={rsBrazilLogo} alt="RS Brazil" className="h-16 md:h-20 object-contain" />
                </div>
              </div>

              <div className="text-center">
                <h3 className="text-xl md:text-xl font-medium text-[#000066] mb-4 md:mb-6">{t("lineUp")}</h3>
                <div className="flex gap-4 items-center justify-center">
                  <img src={climateBasecampLogo} alt="Climate Basecamp" className="h-12 md:h-16 object-contain" />
                  <img src={falaLogo} alt="Fala" className="h-12 md:h-16 object-contain" />
                </div>
              </div>
            </div>
          </div>
          END OF COMMENTED OUT SECTION */}
        </main>
      </div>

      <div className="w-full mt-6 md:mt-8 flex flex-col items-center">
        <HowItWorks />
      </div>

      {/* LINE UP section */}
      <div className="w-full bg-white dark:bg-background flex flex-col items-center">
        <h2 className="font-fractul font-bold text-[hsl(var(--climavar-navy))] text-center text-2xl md:text-3xl mt-12 md:mt-16 mb-3 md:mb-4">
          {t("lineUp")}
        </h2>

        {/* Developed By row */}
        <div className="w-full pt-2 md:pt-3 pb-2 md:pb-3 flex flex-col items-center">
          <p className="mb-4 text-xl md:text-2xl font-bold text-[hsl(var(--climavar-navy))] tracking-wide">
            {t("developedBy")}
          </p>
          <a href="https://greenfutures.exeter.ac.uk/ncit/" target="_blank" rel="noopener noreferrer">
            <img src={ncitLogo} alt="NCIT" className="h-24 md:h-32 object-contain hover:opacity-80 transition-opacity dark:brightness-[2] dark:contrast-75" />
          </a>
        </div>

        {/* Supported By row */}
        <div className="w-full pt-2 md:pt-3 pb-16 md:pb-20 flex flex-col items-center bg-white dark:bg-background">
          <p className="mb-6 text-xl md:text-2xl font-bold text-[hsl(var(--climavar-navy))] tracking-wide">
            {t("supportedBy")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-8 md:gap-12 px-4">
            <a href="https://www.ufrgs.br/site/" target="_blank" rel="noopener noreferrer">
              <img src={ufrgsLogo} alt="UFRGS" className="h-24 md:h-32 object-contain hover:opacity-80 transition-opacity" />
            </a>
            <a href="https://portal.ufpel.edu.br/" target="_blank" rel="noopener noreferrer">
              <img src={ufpelLogo} alt="UFPEL" className="h-24 md:h-32 object-contain hover:opacity-80 transition-opacity" />
            </a>
            <a href="https://climategpt.ai/" target="_blank" rel="noopener noreferrer">
              <img src={climategptLogo} alt="ClimateGPT" className="h-12 md:h-16 object-contain hover:opacity-80 transition-opacity" />
            </a>
          </div>
        </div>
      </div>

      <Footer />
    </div>
  );
};

export default Index;
