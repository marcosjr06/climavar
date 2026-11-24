import { AnalyticsOptOut } from "@/components/AnalyticsOptOut";
import { Navigation } from "@/components/Navigation";
import { Footer } from "@/components/Footer";
import { useLanguage } from "@/contexts/LanguageContext";
import { SEO } from "@/components/SEO";

const Privacy = () => {
  const { t } = useLanguage();

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <SEO
        title="Privacy Policy — ClimaVAR"
        description="How ClimaVAR handles your data: no login required, minimal data collection, and clear deletion policies for our climate fact-checking service."
        path="/privacy"
      />
      <Navigation />

      <main className="flex-1 container mx-auto px-4 sm:px-6 pt-24 md:pt-32 pb-16 md:pb-24">
        <div className="max-w-3xl mx-auto">
          <h1 className="text-3xl md:text-4xl font-bold font-fractul text-[hsl(var(--climavar-navy))] mb-8">
            {t("privacyPolicy")}
          </h1>

          <div className="prose prose-lg max-w-none text-[hsl(var(--climavar-navy))]">
            <p className="text-sm text-[hsl(var(--climavar-navy))]/70 mb-8">
              {t("privacyLastUpdated")}: January 2025
            </p>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyOverviewTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyOverviewText")}
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyNoLoginTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyNoLoginText")}
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyDataCollectedTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyDataCollectedText")}
              </p>
              <ul className="list-disc pl-6 space-y-2 mb-4">
                <li>{t("privacyDataItem1")}</li>
                <li>{t("privacyDataItem2")}</li>
                <li>{t("privacyDataItem3")}</li>
              </ul>
              <p className="mb-4 leading-relaxed">
                {t("privacyDataNote")}
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyPurposeTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyPurposeText")}
              </p>
              <ul className="list-disc pl-6 space-y-2">
                <li>{t("privacyPurposeItem1")}</li>
                <li>{t("privacyPurposeItem2")}</li>
                <li>{t("privacyPurposeItem3")}</li>
              </ul>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyNoShareTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyNoShareText")}
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyCookiesTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyCookiesText")}
              </p>
              <AnalyticsOptOut className="underline" />
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyDataDeletionTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyDataDeletionText")}
              </p>
            </section>

            <section className="mb-8">
              <h2 className="text-xl font-semibold mb-4">{t("privacyContactTitle")}</h2>
              <p className="mb-4 leading-relaxed">
                {t("privacyContactText")}{" "}
                <a 
                  href="mailto:M.Oliveira-Jr@exeter.ac.uk" 
                  className="text-[hsl(var(--climavar-red))] hover:underline"
                >
                  M.Oliveira-Jr@exeter.ac.uk
                </a>
              </p>
            </section>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default Privacy;
