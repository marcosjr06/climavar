import { MEDIA_TRIMMING_ENABLED } from "@/lib/flags";
import { prepareMedia, type PrepSummary } from "@/lib/media/prepare";
import { getPrepCopy, summaryLines } from "@/lib/media/copy";
import { useEffect, useMemo, useRef, useState } from "react";
import { buildEducation, markSeen } from "@/lib/deepfake/education";

import { AudioLines, Film, ImageOff, Link2, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDeepfakeVerification } from "@/hooks/useDeepfakeVerification";
import { fetchCapabilities } from "@/lib/deepfake/client";
import {
  type Capabilities,
  formatLatency,
  formatScore,
  MAX_UPLOAD_BYTES,
  type DetectionResult,
  type MediaCandidate,
  type Modality,
  type VerifyResponse,
} from "@/lib/deepfake/types";

import { getMediaCheckCopy } from "@/lib/deepfake/i18n";
import { localizeMediaPresentation } from "@/lib/deepfake/presentationCopy";
import {
  canReverseSearch,
  fetchProvenance,
  SEARCH_ENGINES,
  type ProvenanceState,
} from "@/lib/deepfake/nextSteps";
import { supabase } from "@/integrations/supabase/client";
import { checkTags } from "@/lib/checkConfig";

/** The claim checker expects the language spelled out. */
const CLAIM_LANGUAGE: Record<string, string> = {
  en: "english",
  pt: "portuguese",
  es: "spanish",
  ar: "arabic",
  tr: "turkish",
};
import { logEvent, type Prior } from "@/lib/deepfake/telemetry";
import { useLanguage } from "@/contexts/LanguageContext";
import { VerdictBadge } from "./VerdictBadge";
import { cn } from "@/lib/utils";


interface VerificationPanelProps {
  className?: string;
  /** Optional media URLs discovered on the host page (extension flow). */
  pageMedia?: string[];
}

const Attempts = ({ attempts }: { attempts?: string[] }) => {
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);
  if (!attempts?.length) return null;
  return (
    <details className="mt-2 text-[11px] text-muted-foreground">
      <summary className="cursor-pointer select-none rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">{copy.why}</summary>
      <ul className="mt-1 space-y-1 pl-4">
        {attempts.map((line, i) => (
          <li key={i} className="list-disc break-words">
            {line}
          </li>
        ))}
      </ul>
    </details>
  );
};

/** Neutral, evidence-free state: no score, no bars, no colour. */
const UnavailableCard = ({
  error,
  attempts,
  code,
}: {
  error?: string;
  attempts?: string[];
  code?: string;
}) => {
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);
  // The transparency refusal is a fixed, known message, so it can be shown in
  // the reader's own language rather than the server's English.
  // Server error text is written for the reader — show it verbatim.
  // Visitors see a short friendly line; the exact error stays in the console.
  if (error || attempts?.length) console.error("Media check failed:", code, error, attempts);
  const message = code === "TRANSPARENT_UNSUPPORTED" ? copy.transparentUnsupported : FRIENDLY_MEDIA_ERROR[language] ?? FRIENDLY_MEDIA_ERROR.en;
  return (
    <div className="rounded-xl border border-border bg-muted/30 p-3">
      <VerdictBadge unavailable />
      <p className="mt-2 text-xs text-muted-foreground">{copy.verdicts.unavailable.blurb}</p>
      {message && <p className="mt-1 text-xs text-muted-foreground">{message}</p>}
    </div>
  );
};

const FRIENDLY_MEDIA_ERROR: Record<string, string> = {
  en: "We couldn't check this file right now. Please try again in a moment.",
  pt: "Não conseguimos verificar este arquivo agora. Tente novamente em instantes.",
  es: "No pudimos verificar este archivo ahora. Inténtelo de nuevo en un momento.",
  ar: "لم نتمكن من التحقق من هذا الملف الآن. يرجى المحاولة مرة أخرى بعد قليل.",
  tr: "Bu dosyayı şu anda kontrol edemedik. Lütfen biraz sonra tekrar deneyin.",
};


const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

const fileNameOf = (url: string) => {
  try {
    return new URL(url).pathname.split("/").filter(Boolean).pop() || hostOf(url);
  } catch {
    return url;
  }
};

/** Icon + filename tile, used whenever a preview image cannot be shown. */
const MediaTile = ({
  url,
  modality,
  size = "h-24 w-24",
}: {
  url: string;
  modality: Modality;
  size?: string;
}) => {
  const Icon = modality === "video" ? Film : modality === "audio" ? AudioLines : ImageOff;
  return (
    <div
      className={cn(
        "flex shrink-0 flex-col items-center justify-center gap-1 rounded-lg border border-border bg-muted p-1.5 text-center",
        size,
      )}
    >
      <Icon className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
      <span className="line-clamp-2 break-all text-[10px] leading-tight text-muted-foreground">
        {fileNameOf(url)}
      </span>
    </div>
  );
};

/** The media a verdict describes must always be visible next to it. */
const AnalysedThumb = ({
  url,
  modality,
  onSize,
  blurred,
  onReveal,
  fromHost,
}: {
  url: string;
  modality: Modality;
  onSize?: (size: { width: number; height: number }) => void;
  blurred?: boolean;
  onReveal?: () => void;
  fromHost?: string | null;
}) => {
  const [failed, setFailed] = useState(false);
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);

  if (modality !== "image" || failed) {
    return <MediaTile url={url} modality={modality} />;
  }

  const image = (
    <img
      src={url}
      alt={copy.analysedThumbAlt}
      onError={() => setFailed(true)}
      onLoad={(e) =>
        onSize?.({
          width: e.currentTarget.naturalWidth,
          height: e.currentTarget.naturalHeight,
        })
      }
      className="h-24 w-24 shrink-0 rounded-lg border border-border object-cover"
      style={blurred ? { filter: "blur(14px)", transform: "scale(1.06)" } : undefined}
      loading="lazy"
    />
  );

  if (!blurred && !fromHost) return image;

  return (
    <div className="shrink-0">
      <div className="relative h-24 w-24 overflow-hidden rounded-lg">
        {image}
        {blurred && (
          <button
            type="button"
            onClick={onReveal}
            className="absolute inset-0 flex items-center justify-center bg-background/30 text-[11px] font-medium text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            <span className="rounded-md bg-background/90 px-2 py-1">{copy.showImage}</span>
          </button>
        )}
      </div>
      {fromHost && (
        <p
          className="mt-1 w-24 truncate whitespace-nowrap text-[10px] leading-tight text-muted-foreground"
          title={copy.imageFrom(fromHost)}
        >
          {copy.imageFrom(fromHost)}
        </p>
      )}
    </div>
  );
};


/** One tile in the alternatives chooser. Respects the candidate's kind. */
const AlternativeTile = ({
  candidate,
  disabled,
  onPick,
  blurred,
  onReveal,
}: {
  candidate: MediaCandidate;
  disabled?: boolean;
  onPick: () => void;
  blurred?: boolean;
  onReveal?: () => void;
}) => {
  const [failed, setFailed] = useState(false);
  const { language } = useLanguage();
  const mc = getMediaCheckCopy(language);
  const showImage = candidate.kind === "image" && !failed;

  if (showImage && blurred) {
    return (
      <button
        type="button"
        onClick={onReveal}
        className="relative h-[60px] w-[60px] overflow-hidden rounded-md border border-border p-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        title={mc.showImage}
      >
        <img
          src={candidate.url}
          alt=""
          onError={() => setFailed(true)}
          className="h-14 w-14 rounded object-cover"
          style={{ filter: "blur(14px)", transform: "scale(1.06)" }}
          loading="lazy"
        />
        <span className="absolute inset-0 flex items-center justify-center bg-background/30 text-[9px] font-medium">
          <span className="rounded bg-background/90 px-1 py-0.5">{mc.showImage}</span>
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onPick}
      className="rounded-md border border-border p-0.5 transition hover:border-primary disabled:opacity-50"
      title={candidate.alt || candidate.source}
    >
      {showImage ? (
        <img
          src={candidate.url}
          alt={candidate.alt || candidate.source}
          onError={() => setFailed(true)}
          className="h-14 w-14 rounded object-cover"
          loading="lazy"
        />
      ) : (
        <MediaTile url={candidate.url} modality={candidate.kind} size="h-14 w-14" />
      )}
    </button>
  );
};


/**
 * Where else this image appears. Requested after the verdict has landed, so it
 * can never delay the result. Pages, never dates — and a list of pages is a
 * lead, not a verdict.
 */
const Provenance = ({ result }: { result: DetectionResult }) => {
  const { language } = useLanguage();
  const mc = getMediaCheckCopy(language);
  const analysedUrl = result.analysedUrl;
  const searchable = canReverseSearch(analysedUrl);
  const [state, setState] = useState<ProvenanceState>({ status: "idle" });
  const loggedRef = useRef(false);

  useEffect(() => {
    if (!searchable || !analysedUrl) return;
    let cancelled = false;
    setState({ status: "loading" });
    void fetchProvenance(analysedUrl).then((next) => {
      if (cancelled) return;
      setState(next);
      if (next.status === "found" && !loggedRef.current) {
        loggedRef.current = true;
        logEvent("reverse_search", { engine: "vision", verdict: result.verdict });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [analysedUrl, searchable, result.verdict]);

  const caption = result.caption?.text?.trim() || null;

  const manualFallback = (
    <div className="mt-2 space-y-2">
      <p>{mc.reverseBody}</p>
      {searchable ? (
        <>
          <div className="flex flex-wrap gap-2">
            {SEARCH_ENGINES.map((engine) => (
              <a
                key={engine.id}
                href={engine.build(analysedUrl!)}
                target="_blank"
                rel="noopener noreferrer"
                title={localizeMediaPresentation(engine.hint, language)}
                onClick={() =>
                  logEvent("reverse_search", { engine: engine.id, verdict: result.verdict })
                }
                className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-foreground/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {engine.label}
              </a>
            ))}
          </div>
          <p className="text-[11px] text-muted-foreground">{mc.reverseDisclosure}</p>
        </>
      ) : (
        <p>
          {mc.reverseOfflinePre}
          <a
            href="https://lens.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="underline underline-offset-2"
          >
            {mc.reverseOfflineLink}
          </a>
          {mc.reverseOfflinePost}
        </p>
      )}
    </div>
  );

  return (
    // A list that has arrived is the answer to the question in the heading, so it
    // is shown without a further click; the line under it travels with the list.
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer select-none rounded-sm text-xs font-medium text-foreground/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        {mc.reverseHeading}
      </summary>
      {state.status === "loading" && <p className="mt-2">{mc.provenanceLoading}</p>}
      {state.status === "found" && (
        <div className="mt-2 space-y-2">
          {/*
           * Three facts, laid side by side for reading. The tool draws no
           * conclusion from them; the reader does.
           */}
          {caption && (
            <div className="space-y-1">
              <p className="text-[11px]">
                <span className="text-muted-foreground">{mc.discrepancyPageSays}: </span>
                <span className="text-foreground">“{caption}”</span>
              </p>
              {state.labels.length > 0 && (
                <p className="text-[11px]">
                  <span className="text-muted-foreground">{mc.discrepancyLooksLike}: </span>
                  <span className="text-foreground">{state.labels.join(" · ")}</span>
                </p>
              )}
            </div>
          )}
          {/*
           * Guidance sits before the headings so each heading stays attached to
           * its own list. Exact copies and lookalikes are separated: saying an
           * image "appeared on" a page Google merely found similar would be a
           * false statement about where a photograph was published.
           */}
          <p className="text-[11px] text-muted-foreground">{mc.provenanceCompareGuidance}</p>

          {(() => {
            const exact = state.pages.filter((p) => p.match !== "similar");
            const similar = state.pages.filter((p) => p.match === "similar");
            const list = (pages: typeof state.pages) => (
              <ul className="space-y-1.5">
                {pages.map((page) => (
                  <li key={page.url}>
                    <a
                      href={page.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="text-xs text-foreground">{page.host}</span>
                      {page.title && (
                        <span className="block text-[11px] text-muted-foreground">{page.title}</span>
                      )}
                    </a>
                  </li>
                ))}
              </ul>
            );
            return (
              <div className="space-y-2">
                {exact.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-foreground/80">
                      {mc.provenanceExactHeading}
                    </p>
                    {list(exact)}
                  </div>
                )}
                {similar.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-foreground/80">
                      {mc.provenanceSimilarHeading}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{mc.provenanceSimilarNote}</p>
                    {list(similar)}
                  </div>
                )}
              </div>
            );
          })()}
          <p className="text-[11px] text-muted-foreground">{mc.provenanceWhereNotWhen}</p>
          <p className="text-[11px] text-muted-foreground">{mc.provenanceDisclosure}</p>
        </div>
      )}
      {state.status === "none" && <p className="mt-2">{mc.provenanceNone}</p>}
      {(state.status === "unavailable" || state.status === "idle") && manualFallback}
    </details>
  );
};

/**
 * The words the page attached to the image, quoted exactly and put through the
 * existing claim checker automatically. Never summarised, never generated.
 */
const CaptionCheck = ({ result }: { result: DetectionResult }) => {
  const { language, t } = useLanguage();
  const mc = getMediaCheckCopy(language);
  const caption = result.caption;
  const [claim, setClaim] = useState<
    | { status: "loading" }
    | { status: "done"; misinformation: number; text: string; unverified: boolean }
    | { status: "out_of_scope" }
    | { status: "failed" }
  >({ status: "loading" });

  useEffect(() => {
    if (!caption?.text) return;
    let cancelled = false;
    setClaim({ status: "loading" });
    void supabase.functions
      .invoke("check-misclassification", {
        body: { text: caption.text, language: CLAIM_LANGUAGE[language] ?? "english", ...checkTags("web") },
      })
      .then(({ data, error }) => {
        if (cancelled) return;
        if (data?.out_of_scope) {
          setClaim({ status: "out_of_scope" });
          return;
        }
        if (error || !data || typeof data.misinformation === "undefined") {
          setClaim({ status: "failed" });
          return;
        }
        setClaim({
          status: "done",
          misinformation: Number(data.misinformation),
          text: String(data.llm_response ?? ""),
          unverified: data.degraded === true || (typeof data.source === "string" && data.source.trim().toLowerCase() === "backup"),
        });
      })
      .catch(() => {
        if (!cancelled) setClaim({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [caption?.text, language]);

  if (!caption?.text) return null;

  const claimInput =
    typeof document === "undefined" ? null : document.getElementById("climate-claim-input");

  const tone =
    claim.status === "done"
      ? claim.misinformation === 0
        ? "border-emerald-300 bg-emerald-50 text-emerald-900"
        : claim.misinformation === 1
          ? "border-red-300 bg-red-50 text-red-900"
          : "border-amber-300 bg-amber-50 text-amber-900"
      : "";

  // Same rendering as the main checker: the verdict title is the text before
  // the first "!", and the body shows only what follows it — never both.
  const claimTitle =
    claim.status === "done" && claim.text.indexOf("!") > 0
      ? claim.text.slice(0, claim.text.indexOf("!")).trim()
      : "";
  const claimBody =
    claim.status === "done"
      ? claimTitle
        ? claim.text.slice(claim.text.indexOf("!") + 1).trim()
        : claim.text
      : "";


  return (
    <div className="space-y-2 text-xs text-muted-foreground">
      <p className="text-xs font-medium text-foreground/80">{mc.captionHeading}</p>
      <blockquote dir="auto" className="border-s-2 border-border ps-3 text-xs text-foreground">
        “{caption.text}”{" "}
        <span className="text-muted-foreground">{mc.captionSource[caption.source]}</span>
      </blockquote>
      {claim.status === "loading" && <p>{mc.captionChecking}</p>}
      {claim.status === "failed" && <p>{mc.captionFailed}</p>}
      {claim.status === "out_of_scope" && <p>{mc.captionOutOfScope}</p>}
      {claim.status === "done" && (
        <div className={cn("rounded-lg border p-2 text-xs", tone)}>
          {claimTitle && <p dir="auto" className="font-semibold">{claimTitle}</p>}
          <p dir="auto" className="mt-1 leading-relaxed">{claimBody}</p>
          {claim.unverified && (
            <p role="status" className="mt-2 font-semibold">{t("sourceUnverified")}</p>
          )}
        </div>
      )}
      {claimInput && (
        <button
          type="button"
          className="rounded-sm text-[11px] underline underline-offset-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          onClick={() => {
            logEvent("caption_handoff", { verdict: result.verdict });
            claimInput.scrollIntoView({ behavior: "smooth", block: "center" });
            (claimInput as HTMLTextAreaElement).focus();
          }}
        >
          {mc.captionSomethingElse}
        </button>
      )}
    </div>
  );
};

const NextSteps = ({ result }: { result: DetectionResult }) => (
  <div className="mt-4 space-y-3 border-t border-border pt-3">
    <Provenance result={result} />
    <CaptionCheck result={result} />
  </div>
);

interface ResultCardProps {
  result: DetectionResult;
  onPickAlternative: (candidate: MediaCandidate) => void;
  disabled?: boolean;
  uploadedFile?: { name: string; type: string } | null;
}

const ResultCard = ({ result, onPickAlternative, disabled, uploadedFile }: ResultCardProps) => {
  const { language } = useLanguage();
  const mc = getMediaCheckCopy(language);
  const [thumbnailSize, setThumbnailSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const [revealed, setRevealed] = useState<string[]>([]);
  const scraped = Boolean(result.sourcePage);
  const isBlurred = (_url: string) => false;
  const reveal = (url: string) => setRevealed((prev) => (prev.includes(url) ? prev : [...prev, url]));

  const education = useMemo(
    () =>
      buildEducation({
        result,
        fileName: uploadedFile?.name,
        fileType: uploadedFile?.type,
        pixelWidth: thumbnailSize?.width,
        pixelHeight: thumbnailSize?.height,
      }),
    [result, uploadedFile?.name, uploadedFile?.type, thumbnailSize?.width, thumbnailSize?.height],
  );

  if (result.simulated) {
    return <UnavailableCard error={result.notes} attempts={result.attempts} />;
  }

  const copy = mc.verdicts[result.verdict];
  const alternatives = (result.alternatives ?? []).slice(0, 6);

  return (
    <div className="rounded-xl border border-border p-3">
      {result.redirectedTo && (
        <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
          {mc.redirectWarning(result.redirectedTo, result.requestedDomain ?? "")}
        </p>
      )}
      {result.analysedIsPoster && (
        <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
          {mc.posterWarning}
        </p>
      )}
      <div className="flex gap-3">
        {result.analysedUrl && (
          <AnalysedThumb
            url={result.analysedUrl}
            modality={result.modality}
            onSize={setThumbnailSize}
            blurred={isBlurred(result.analysedUrl)}
            onReveal={() => reveal(result.analysedUrl!)}
            fromHost={scraped ? hostOf(result.sourcePage!) : null}
          />
        )}



        <div className="min-w-0 flex-1">
          <VerdictBadge result={result} />
          <p className="mt-2 text-xs text-muted-foreground">{copy.blurb}</p>
          {(result.limitations ?? []).length > 0 && (
            <ul className="mt-2 list-disc space-y-1 ps-4 text-xs text-foreground/80">
              {(result.limitations ?? []).map((line, i) => (
                <li key={i}>{localizeMediaPresentation(line, language)}</li>
              ))}
            </ul>
          )}

          {result.sourcePage && result.analysedUrl && (
            <p className="mt-1 text-[11px] text-muted-foreground">
              {mc.checkedFrom(localizeMediaPresentation(result.analysedVia ?? mc.media, language), hostOf(result.sourcePage))}
              <a
                href={result.analysedUrl}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-2"
              >
                {mc.viewImage}
              </a>
            </p>
          )}
        </div>
      </div>

      {result.signals.length > 0 && (
        <dl className="mt-3 space-y-1.5">
          {result.signals.map((signal) =>
            signal.score > 0 ? (
              <div key={signal.key} className="flex flex-wrap items-center gap-3">
                <dt className="w-40 max-w-full shrink-0 text-xs text-muted-foreground">{localizeMediaPresentation(signal.label, language)}</dt>
                <dd className="flex min-w-20 flex-1 items-center gap-2">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary"
                      style={{ width: `${Math.round(Math.min(1, signal.score) * 100)}%` }}
                    />
                  </div>
                  <span dir="ltr" className="w-10 text-end text-xs tabular-nums text-muted-foreground">
                    {formatScore(signal.score)}
                  </span>
                </dd>
              </div>
            ) : (
              <p key={signal.key} className="text-xs text-muted-foreground">
                {localizeMediaPresentation(signal.label, language)}
              </p>
            ),
          )}
        </dl>
      )}

      <NextSteps result={result} />

      <details
        className="mt-3 text-xs text-muted-foreground"
        onToggle={(e) => {
          if (e.currentTarget.open && education.note) {
            markSeen(education.note.id);
            logEvent("explanation_opened", {
              note_id: education.note.id,
              verdict: result.verdict,
            });
          }
        }}
      >
        <summary className="cursor-pointer select-none rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">{localizeMediaPresentation(education.label, language)}</summary>
        <p className="mt-2 leading-relaxed">{localizeMediaPresentation(education.line, language)}</p>
        {education.note && (
          <>
            <hr className="my-3 border-border" />
            <p className="font-semibold text-foreground/80">{localizeMediaPresentation(education.note.heading, language)}</p>
            <p className="mt-1 leading-relaxed">{localizeMediaPresentation(education.note.body, language)}</p>
          </>
        )}
      </details>



      {alternatives.length > 0 && (
        <details className="mt-3 text-[11px] text-muted-foreground">
          <summary className="cursor-pointer select-none rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            {mc.alternatives(alternatives.length)}
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {alternatives.map((candidate) => (
              <AlternativeTile
                key={candidate.url}
                candidate={candidate}
                disabled={disabled}
                onPick={() => onPickAlternative(candidate)}
                blurred={isBlurred(candidate.url)}
                onReveal={() => reveal(candidate.url)}
              />
            ))}
          </div>
        </details>
      )}


      <p className="mt-3 text-[11px] text-muted-foreground">
        {result.provider} · {mc.modality[result.modality]} · {formatLatency(result.latencyMs)} ·{" "}
        {mc.certainty[result.certainty]}
      </p>
    </div>
  );
};

/**
 * An optional control beside the input, answered BEFORE the check is submitted —
 * never an interruption during the wait, and never a gate on the result. Toggling
 * a chip selects it; toggling again clears it. Nothing is selected by default.
 */
const HunchControl = ({
  value,
  onChange,
}: {
  value: Prior | null;
  onChange: (next: Prior | null) => void;
}) => {
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);
  const options: { key: Prior; label: string }[] = [
    { key: "thought_real", label: copy.hunchReal },
    { key: "suspicious", label: copy.hunchSuspicious },
  ];
  return (
    <div
      role="group"
      aria-label={copy.hunchLabel}
      className="mt-3 rounded-lg border border-border bg-muted/40 px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground"
    >
      <span className="font-medium">{copy.hunchLabel}</span>
      {options.map((option) => {
        const selected = value === option.key;
        return (
          <button
            key={option.key}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(selected ? null : option.key)}
            className={cn(
              "rounded-full border px-3 py-1 text-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected
                ? "border-primary bg-primary/10 text-foreground"
                : "border-border text-muted-foreground hover:border-foreground/40",
            )}
          >
            {option.label}
          </button>
        );
      })}
      <button
        type="button"
        aria-pressed={value === "skipped"}
        onClick={() => onChange(value === "skipped" ? null : "skipped")}
        className={cn(
          "ms-auto text-xs underline-offset-2 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded",
          value === "skipped" ? "text-foreground font-medium" : "text-muted-foreground",
        )}
      >
        {copy.hunchSkip}
      </button>
    </div>
  );
};



/** Full demo surface for deepfake / synthetic-media verification. */
export const VerificationPanel = ({ className, pageMedia = [] }: VerificationPanelProps) => {
  const { status, responses, isVerifying, checkFiles, checkUrl, checkPageMedia, abort, reset } =
    useDeepfakeVerification();
  const [url, setUrl] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);
  const [lastUrl, setLastUrl] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<{ name: string; type: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [caps, setCaps] = useState<Capabilities | null>(null);
  const { language } = useLanguage();
  const copy = getMediaCheckCopy(language);
  const prepCopy = getPrepCopy(language);
  const [prepProgress, setPrepProgress] = useState<string | null>(null);
  const [prepShowWhy, setPrepShowWhy] = useState(false);
  const [prepSummaries, setPrepSummaries] = useState<PrepSummary[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetchCapabilities().then((value) => {
      if (!cancelled) setCaps(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The hunch is an optional form control beside the input — answered before the
  // check is submitted, riding on the check event itself, and cleared after each
  // check settles so the next check starts fresh.
  const [hunch, setHunch] = useState<Prior | null>(null);
  // The hunch as submitted with the latest check, kept for the post-verdict
  // comparison line after the control itself has been cleared.
  const [lastHunch, setLastHunch] = useState<Prior | null>(null);
  useEffect(() => {
    if (status === "done" || status === "aborted") setHunch(null);
  }, [status]);
  const submitHunch = (): Prior | undefined => {
    setLastHunch(hunch);
    return hunch ?? undefined;
  };


  // Unknown capabilities: assume only image is available — removing a claim is the safe direction.
  const imageEnabled = caps?.image ?? true;
  const videoEnabled = caps?.video ?? false;
  const audioEnabled = caps?.audio ?? false;

  const subtitle = audioEnabled
    ? copy.subtitleWithAudio
    : videoEnabled
      ? copy.subtitleNoAudio
      : copy.subtitleImageOnly;

  const acceptTypes = [
    imageEnabled ? "image/*" : null,
    videoEnabled ? "video/*" : null,
    audioEnabled ? "audio/*" : null,
  ]
    .filter(Boolean)
    .join(",");


  const handleFile = (file?: File | null) => {
    setLocalError(null);
    if (!file) return;
    const kind: Modality = file.type.startsWith("video/")
      ? "video"
      : file.type.startsWith("audio/")
        ? "audio"
        : "image";
    // Video and audio are trimmed in the browser, so only images (and the
    // undecodable fallback, checked by the client) face the original-size ceiling.
    if (!MEDIA_TRIMMING_ENABLED) {
      // Live site: send the original file as before; trimming is preview-only until tested.
      if (file.size > MAX_UPLOAD_BYTES[kind]) {
        setLocalError(copy.sizeLimit(copy.modality[kind], Math.round(MAX_UPLOAD_BYTES[kind] / 1024 / 1024)));
        return;
      }
      setUploadedFile({ name: file.name, type: file.type });
      setPrepSummaries([]);
      setPrepShowWhy(false);
      void checkFiles([{ file, kind }], submitHunch());
      return;
    }
    if (kind === "image" && file.size > MAX_UPLOAD_BYTES[kind]) {
      setLocalError(
        copy.sizeLimit(copy.modality[kind], Math.round(MAX_UPLOAD_BYTES[kind] / 1024 / 1024)),
      );
      return;
    }
    setUploadedFile({ name: file.name, type: file.type });
    setPrepSummaries([]);
    setPrepShowWhy(kind === "video");
    void checkFiles([], submitHunch(), async (signal) => {
      try {
        const prepared = await prepareMedia(file, kind, {
          audioEnabled,
          signal,
          onProgress: (stage, f) =>
            setPrepProgress(
              stage === "video" ? prepCopy.preparingVideo(Math.round(f * 100)) : prepCopy.preparingAudio,
            ),
        });
        setPrepSummaries(prepared.summaries);
        return prepared.items;
      } finally {
        setPrepProgress(null);
      }
    });
  };

  const pickAlternative = (candidate: MediaCandidate, sourcePage?: string | null) => {
    const page = sourcePage ?? lastUrl;
    if (!page) return;
    void checkUrl(page, { mediaUrl: candidate.url, prior: submitHunch() });
  };

const renderResponse = (response: VerifyResponse, i: number) => {
    if (response.ok === true && "result" in response) {
      return (
        <li key={i}>
          <ResultCard
            result={response.result}
            disabled={isVerifying}
            uploadedFile={uploadedFile}
            onPickAlternative={(candidate) => pickAlternative(candidate, response.result.sourcePage)}
          />
        </li>
      );
    }
    if (response.ok === true) return null;
    return (
      <li key={i}>
        <UnavailableCard error={response.error} attempts={response.attempts} code={response.code} />
      </li>
    );

  };

  // "Clear" resets the whole check: results, the URL field, and any uploaded
  // file (including the hidden input's value so the same file can be picked again).
  const handleClear = () => {
    reset();
    setPrepSummaries([]);
    setUrl("");
    setUploadedFile(null);
    setLocalError(null);
    setLastUrl(null);
    setLastHunch(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  return (
    <section
      className={cn(
        "p-6 md:p-8 bg-card/90 backdrop-blur-sm shadow-xl rounded-[32px] md:rounded-[40px] outline outline-2 outline-offset-[-1px] outline-border text-card-foreground",
        className,
      )}
    >
      <header className="mb-4">
        <h2 className="font-fractul text-lg font-bold tracking-wide">{copy.heading}</h2>
        <p className="text-sm text-muted-foreground">
          {subtitle}
        </p>
      </header>

      <HunchControl value={hunch} onChange={setHunch} />

      <div className="flex flex-col gap-3 sm:flex-row">
        <input
          ref={fileRef}
          type="file"
          accept={acceptTypes}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          className="gap-2"
          disabled={isVerifying}
          onClick={() => fileRef.current?.click()}
        >
          <Upload className="h-4 w-4" />
          {videoEnabled || audioEnabled ? copy.uploadMedia : copy.uploadImage}
        </Button>

        <div className="flex min-w-0 flex-1 gap-2">
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={
              videoEnabled || audioEnabled ? copy.urlPlaceholder : copy.urlPlaceholderImageOnly
            }
            aria-label={copy.urlAriaLabel}
          />
          <Button
            type="button"
            className="gap-2"
            disabled={isVerifying || url.trim().length < 8}
            onClick={() => {
              setLocalError(null);
              const trimmed = url.trim();
              try {
                const parsed = new URL(trimmed);
                if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
                  throw new Error("bad protocol");
                }
              } catch {
                setLocalError(copy.badUrl);
                return;
              }
              setUploadedFile(null);
              setPrepSummaries([]);
              setPrepShowWhy(false);
              setLastUrl(trimmed);
              void checkUrl(trimmed, { prior: submitHunch() });
            }}
          >
            <Link2 className="h-4 w-4" />
            {copy.check}
          </Button>
        </div>
      </div>

      {pageMedia.length > 0 && (
        <Button
          type="button"
          variant="secondary"
          className="mt-3 w-full"
          disabled={isVerifying}
          onClick={() => void checkPageMedia(pageMedia, undefined, submitHunch())}
        >
          {copy.checkPageMedia(pageMedia.length)}
        </Button>
      )}

      {isVerifying && (
        <div className="mt-4 rounded-lg border border-border bg-muted/40 p-3">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <VerdictBadge loading />
              {prepProgress && <p className="text-xs text-muted-foreground">{prepProgress}</p>}
              {prepShowWhy && <p className="text-xs text-muted-foreground">{prepCopy.whyFrames}</p>}
            </div>
            <Button type="button" variant="ghost" size="sm" className="gap-1" onClick={abort}>
              <X className="h-3.5 w-3.5" />
              {copy.cancel}
            </Button>
          </div>
        </div>
      )}

      {status === "aborted" && (
        <p className="mt-3 text-sm text-muted-foreground">{copy.cancelled}</p>
      )}

      {localError && <p className="mt-3 text-sm text-muted-foreground">{localError}</p>}

      {!isVerifying && status === "done" && summaryLines(prepCopy, prepSummaries).length > 0 && (
        <div className="mt-3 space-y-0.5 text-xs text-muted-foreground">
          {summaryLines(prepCopy, prepSummaries).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}

      {status === "done" && lastHunch && lastHunch !== "skipped" && (() => {
        const hit = responses.find((r) => r.ok === true && "result" in r);
        const v = hit && "result" in hit ? hit.result.verdict : null;
        if (!v || !copy.verdicts[v]) return null;
        const hunchText = lastHunch === "thought_real" ? copy.hunchReal : copy.hunchSuspicious;
        return (
          <p className="mt-3 text-xs text-muted-foreground">
            {copy.hunchComparison(hunchText, copy.verdicts[v].title)}
          </p>
        );
      })()}

      {(responses.length > 0 || prepSummaries.some((s) => s.type === "noSpeech")) && !isVerifying && (
        <>
          <ul className="mt-4 space-y-3">{responses.map(renderResponse)}</ul>
<Button type="button" variant="ghost" size="sm" className="mt-3" onClick={handleClear}>
            {copy.clear}
          </Button>
        </>
      )}
      <p className="mt-5 border-t border-border pt-3 text-[11px] leading-relaxed text-muted-foreground">
        <strong className="font-semibold">{copy.disclaimerTitle}</strong> {copy.disclaimerBody}
      </p>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">{copy.privacyNote}</p>

    </section>
  );
};

export default VerificationPanel;
