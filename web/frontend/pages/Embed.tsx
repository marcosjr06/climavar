import { useState, useEffect } from "react";
import { Navigation } from "@/components/Navigation";
import { Footer } from "@/components/Footer";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/LanguageContext";
import { SEO } from "@/components/SEO";
import { Check, Copy, Code, ExternalLink, Shield, Zap, Globe } from "lucide-react";

const Embed = () => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  const embedCode = `<iframe
  src="https://climavar.com/widget"
  width="480"
  height="520"
  frameborder="0"
  style="border: none; max-width: 100%; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.1);"
  title="ClimaVAR Climate Fact-Check Widget"
  allowtransparency="true"
></iframe>`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(embedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older browsers
      const textarea = document.createElement("textarea");
      textarea.value = embedCode;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <SEO
        title="Embed ClimaVAR Widget — Climate Fact-Check for Your Website"
        description="Add the ClimaVAR climate fact-check widget to your website. Free, no login required, embeddable iframe. Fight climate misinformation on your platform."
        path="/embed"
      />
      <div
        className="flex-1 relative"
        style={{
          backgroundImage: 'url(/about_us_background.svg)',
          backgroundSize: 'cover',
          backgroundPosition: 'top center',
          backgroundRepeat: 'no-repeat',
        }}
      >
        {/* Dark mode overlay */}
        <div className="absolute inset-0 bg-transparent dark:bg-background/90 pointer-events-none" />
        <Navigation />

      <main className="relative flex-1 pt-24 md:pt-32 pb-16 md:pb-24">
        <div className="container mx-auto px-4 sm:px-6">
          {/* Hero */}
          <div className="max-w-3xl mx-auto text-center mb-12 md:mb-16">
            <h1 className="font-fractul text-3xl sm:text-4xl md:text-5xl font-bold text-[hsl(var(--climavar-navy))] mb-4 md:mb-6">
              {t("embedTitle")}
            </h1>
            <p className="text-base md:text-lg text-[hsl(var(--climavar-navy))]/80 leading-relaxed px-4">
              {t("embedDescription")}
            </p>
          </div>

          {/* Feature cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 md:gap-6 max-w-4xl mx-auto mb-12 md:mb-16">
            <Card className="p-5 md:p-6 bg-card border-border shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-center mb-3">
                <div className="w-10 h-10 rounded-full bg-[hsl(var(--climavar-navy))]/10 flex items-center justify-center">
                  <Shield className="w-5 h-5 text-[hsl(var(--climavar-navy))]" />
                </div>
              </div>
              <h3 className="font-fractul text-sm font-bold text-[hsl(var(--climavar-navy))] mb-1.5 text-center">
                {t("embedFeature1Title")}
              </h3>
              <p className="text-xs text-[hsl(var(--climavar-navy))]/70 text-center leading-relaxed">
                {t("embedFeature1Desc")}
              </p>
            </Card>

            <Card className="p-5 md:p-6 bg-card border-border shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-center mb-3">
                <div className="w-10 h-10 rounded-full bg-[hsl(var(--climavar-navy))]/10 flex items-center justify-center">
                  <Zap className="w-5 h-5 text-[hsl(var(--climavar-navy))]" />
                </div>
              </div>
              <h3 className="font-fractul text-sm font-bold text-[hsl(var(--climavar-navy))] mb-1.5 text-center">
                {t("embedFeature2Title")}
              </h3>
              <p className="text-xs text-[hsl(var(--climavar-navy))]/70 text-center leading-relaxed">
                {t("embedFeature2Desc")}
              </p>
            </Card>

            <Card className="p-5 md:p-6 bg-card border-border shadow-sm hover:shadow-md transition-shadow">
              <div className="flex items-center justify-center mb-3">
                <div className="w-10 h-10 rounded-full bg-[hsl(var(--climavar-navy))]/10 flex items-center justify-center">
                  <Globe className="w-5 h-5 text-[hsl(var(--climavar-navy))]" />
                </div>
              </div>
              <h3 className="font-fractul text-sm font-bold text-[hsl(var(--climavar-navy))] mb-1.5 text-center">
                {t("embedFeature3Title")}
              </h3>
              <p className="text-xs text-[hsl(var(--climavar-navy))]/70 text-center leading-relaxed">
                {t("embedFeature3Desc")}
              </p>
            </Card>
          </div>

          {/* Code block */}
          <Card className="max-w-3xl mx-auto mb-12 md:mb-16 border-border shadow-lg overflow-hidden">
            <div className="bg-[hsl(var(--climavar-navy))] px-5 py-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Code className="w-4 h-4 text-white/80" />
                <span className="text-sm font-medium text-white/90">{t("embedCodeTitle")}</span>
              </div>
              <Button
                onClick={handleCopy}
                variant="ghost"
                size="sm"
                className="text-white/80 hover:text-white hover:bg-white/10 h-8 px-3"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 mr-1.5" />
                    {t("embedCopied")}
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 mr-1.5" />
                    {t("embedCopy")}
                  </>
                )}
              </Button>
            </div>
            <CardContent className="p-0">
              <pre className="bg-[#1a1a2e] text-[#a5f3fc] p-5 text-xs md:text-sm overflow-x-auto leading-relaxed font-mono">
                <code>{embedCode}</code>
              </pre>
            </CardContent>
          </Card>

          {/* Live preview */}
          <div className="max-w-3xl mx-auto mb-12 md:mb-16">
            <h2 className="font-fractul text-xl md:text-2xl font-bold text-[hsl(var(--climavar-navy))] mb-6 text-center">
              {t("embedPreviewTitle")}
            </h2>
            <div className="flex justify-center">
              <div
                className="rounded-xl overflow-hidden shadow-lg border border-black/5"
                style={{ maxWidth: 480, width: "100%" }}
              >
                <iframe
                  src="/widget"
                  width="480"
                  height="520"
                  frameBorder="0"
                  style={{ border: "none", maxWidth: "100%", width: "100%" }}
                  title={t("embedPreviewTitle")}
                  allowTransparency
                />
              </div>
            </div>
          </div>

          {/* Customization tips */}
          <div className="max-w-3xl mx-auto">
            <h2 className="font-fractul text-xl md:text-2xl font-bold text-[hsl(var(--climavar-navy))] mb-6 text-center">
              {t("embedTipsTitle")}
            </h2>
            <div className="space-y-4">
              <Card className="p-5 border-border">
                <h3 className="text-sm font-bold text-[hsl(var(--climavar-navy))] mb-2">
                  {t("embedTipWidthTitle")}
                </h3>
                <p className="text-xs text-[hsl(var(--climavar-navy))]/70 leading-relaxed mb-2">
                  {t("embedTipWidthDesc")}
                </p>
                <code className="block bg-[hsl(var(--climavar-navy))]/[0.04] rounded-md px-3 py-2 text-[11px] font-mono text-[hsl(var(--climavar-navy))]/80">
                  width=&quot;480&quot;
                </code>
              </Card>

              <Card className="p-5 border-border">
                <h3 className="text-sm font-bold text-[hsl(var(--climavar-navy))] mb-2">
                  {t("embedTipHeightTitle")}
                </h3>
                <p className="text-xs text-[hsl(var(--climavar-navy))]/70 leading-relaxed mb-2">
                  {t("embedTipHeightDesc")}
                </p>
                <code className="block bg-[hsl(var(--climavar-navy))]/[0.04] rounded-md px-3 py-2 text-[11px] font-mono text-[hsl(var(--climavar-navy))]/80">
                  height=&quot;520&quot;
                </code>
              </Card>

              <Card className="p-5 border-border">
                <h3 className="text-sm font-bold text-[hsl(var(--climavar-navy))] mb-2">
                  {t("embedTipStyleTitle")}
                </h3>
                <p className="text-xs text-[hsl(var(--climavar-navy))]/70 leading-relaxed mb-2">
                  {t("embedTipStyleDesc")}
                </p>
                <code className="block bg-[hsl(var(--climavar-navy))]/[0.04] rounded-md px-3 py-2 text-[11px] font-mono text-[hsl(var(--climavar-navy))]/80">
                  style=&quot;border: none; max-width: 100%;&quot;
                </code>
              </Card>
            </div>
          </div>

          {/* CTA */}
          <div className="max-w-2xl mx-auto mt-12 md:mt-16 text-center">
            <p className="text-sm text-[hsl(var(--climavar-navy))]/70 mb-4">
              {t("embedQuestions")}
            </p>
            <Button
              asChild
              className="bg-[hsl(var(--climavar-navy))] hover:bg-[hsl(var(--climavar-navy))]/90 text-white rounded-full px-8"
            >
              <a href="mailto:M.Oliveira-Jr@exeter.ac.uk">
                <ExternalLink className="w-4 h-4 mr-2" />
                {t("embedContact")}
              </a>
            </Button>
          </div>
        </div>
      </main>
      </div>

      <Footer />
    </div>
  );
};

export default Embed;
