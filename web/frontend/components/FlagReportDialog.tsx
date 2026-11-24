import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Flag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";

interface FlagReportDialogProps {
  userText: string;
  llmResponse: string | null;
  references: string[];
  misclassification: number | null;
  resultType: "in-game" | "offside" | "caution" | "out-of-game";
}

export const FlagReportDialog = ({
  userText,
  llmResponse,
  references,
  misclassification,
  resultType,
}: FlagReportDialogProps) => {
  const [open, setOpen] = useState(false);
  const [userClassification, setUserClassification] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();
  const { t, language } = useLanguage();

  const handleSubmit = async () => {
    if (!userClassification) {
      toast({
        title: t("error") || "Error",
        description: t("flagSelectError"),
        variant: "destructive",
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const { data, error } = await supabase.functions.invoke("submit-hallucination-report", {
        body: {
          user_text: userText,
          llm_response: llmResponse,
          reference_list: references,
          misclassification: misclassification,
          user_classification: userClassification,
          result_type: resultType,
        },
      });

      if (error || (data && (data as any).error)) throw error || new Error((data as any).error);

      toast({
        title: t("flagSuccess"),
        description: t("flagSuccessDesc"),
      });

      setOpen(false);
      setUserClassification("");
    } catch (error) {
      console.error("Error submitting report:", error);
      toast({
        title: t("error") || "Error",
        description: t("flagErrorDesc"),
        variant: "destructive",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="border-[hsl(var(--climavar-navy))] text-[hsl(var(--climavar-navy))] hover:bg-[hsl(var(--climavar-navy))]/5 dark:border-[hsl(var(--climavar-cyan))] dark:text-[hsl(var(--climavar-cyan))] dark:hover:bg-[hsl(var(--climavar-cyan))]/10 text-sm px-4 py-2 h-auto whitespace-nowrap"
      >
        <Flag className="w-4 h-4 me-2 shrink-0" />
        {t("flagResult")}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent closeLabel={t("close")} dir={language === "ar" ? "rtl" : "ltr"} className="w-[calc(100%-2rem)] sm:max-w-[500px] max-h-[85dvh] overflow-y-auto bg-card z-[10000]">
          <DialogHeader className="text-start sm:text-start pe-6">
            <DialogTitle className="text-[hsl(var(--climavar-navy))] dark:text-white">
              {t("flagReportTitle")}
            </DialogTitle>
            <DialogDescription asChild className="text-start space-y-3 pt-2 dark:text-gray-300">
              <div>
              <p>{t("flagReportDesc")}</p>
              <ul className="list-disc ps-5 space-y-1">
                <li>{t("flagItem1")}</li>
                <li>{t("flagItem2")}</li>
                <li>{t("flagItem3")}</li>
                <li>{t("flagItem4")}</li>
              </ul>
              <p className="text-sm italic">{t("flagDisclaimer")}</p>
              </div>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-[hsl(var(--climavar-navy))] dark:text-white">
                {t("flagQuestion")}
              </label>
              <Select dir={language === "ar" ? "rtl" : "ltr"} value={userClassification} onValueChange={setUserClassification}>
                <SelectTrigger className="w-full bg-white dark:bg-[hsl(224,30%,16%)] dark:text-white dark:border-gray-600 z-50">
                  <SelectValue placeholder={t("flagSelectPlaceholder")} />
                </SelectTrigger>
                <SelectContent className="bg-white dark:bg-[hsl(224,30%,16%)] dark:text-white dark:border-gray-600 z-[10001]">
                  <SelectItem value="in-game">{t("flagInGame")}</SelectItem>
                  <SelectItem value="offside">{t("flagOffside")}</SelectItem>
                  <SelectItem value="caution">{t("flagCaution")}</SelectItem>
                  <SelectItem value="out-of-game">{t("flagOutOfGame")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:space-x-0">
            <Button
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={isSubmitting}
              className="border-gray-300 dark:border-gray-600 dark:text-gray-300"
            >
              {t("flagCancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={isSubmitting || !userClassification}
              className="bg-[hsl(var(--climavar-navy))] hover:bg-[hsl(237,61%,17%)] text-white"
            >
              {isSubmitting ? t("flagSubmitting") : t("flagSubmit")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
