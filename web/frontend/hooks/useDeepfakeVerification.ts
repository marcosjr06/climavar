import { track } from "@/lib/analytics";
import { useCallback, useEffect, useRef, useState } from "react";
import { verifyFile, verifyPageMedia, verifyUrl } from "@/lib/deepfake/client";
import { logEvent, type Prior } from "@/lib/deepfake/telemetry";
import type { Modality, VerifyResponse } from "@/lib/deepfake/types";

type InputMode = "upload" | "direct_link" | "page";

/**
 * Anonymous measurement of a settled check. Nothing about the media itself is
 * recorded — no URL, no filename, no dimensions, no hash. The person's prior
 * expectation (if they chose one) rides on the check row itself.
 */
function logChecks(
  responses: VerifyResponse[],
  submitted: "file" | "url",
  prior?: Prior,
): void {
  for (const response of responses) {
    if (response.ok === true && "result" in response) {
      const result = response.result;
      const inputMode: InputMode =
        submitted === "file" ? "upload" : result.sourcePage ? "page" : "direct_link";
      track("media_check", { media_type: result.modality, input_method: submitted === "file" ? "upload" : "link", entry_point: "web" });
      track("media_check_completed", { input_mode: inputMode, modality: result.modality, verdict: result.verdict });
      logEvent("check", {
        input_mode: inputMode,
        modality: result.modality,
        verdict: result.verdict,
        score: Number(result.score.toFixed(3)),
        provider: result.provider,
        latency_ms: result.latencyMs,
        outcome: "ok",
        prior,
      });
    } else if (response.ok === false) {
      const inputMode: InputMode =
        submitted === "file" ? "upload" : response.sourcePage ? "page" : "direct_link";
      track("media_check_failed", { input_mode: inputMode, code: response.code ?? "error" });
      logEvent("check", { input_mode: inputMode, outcome: response.code ?? "error", prior });
    }
  }
}


export type VerificationStatus = "idle" | "verifying" | "done" | "aborted";

interface UseDeepfakeVerificationResult {
  status: VerificationStatus;
  /** One entry per checked item. Failures are kept as { ok: false } — never swapped for a verdict. */
  responses: VerifyResponse[];
  response: VerifyResponse | null;
  isVerifying: boolean;
  checkFile: (file: File, kind?: Modality, prior?: Prior) => Promise<void>;
  /** Check browser-prepared pieces (frames, speech segment) one after another. */
  checkFiles: (
    items: { file: File; kind: Modality; hash?: string }[],
    prior?: Prior,
    prepare?: (signal: AbortSignal) => Promise<{ file: File; kind: Modality; hash?: string }[]>,
  ) => Promise<void>;
  checkUrl: (
    url: string,
    options?: { kind?: Modality; mediaUrl?: string; prior?: Prior },
  ) => Promise<void>;
  checkPageMedia: (urls: string[], kind?: Modality, prior?: Prior) => Promise<void>;
  abort: () => void;
  reset: () => void;
}

export function useDeepfakeVerification(): UseDeepfakeVerificationResult {
  const [status, setStatus] = useState<VerificationStatus>("idle");
  const [responses, setResponses] = useState<VerifyResponse[]>([]);

  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const runIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const run = useCallback(
    async (
      task: (signal: AbortSignal) => Promise<VerifyResponse[]>,
      submitted: "file" | "url",
      prior?: Prior,
    ): Promise<void> => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const runId = ++runIdRef.current;

      setStatus("verifying");
      track("media_check_submitted", { submitted });
      setResponses([]);

      try {
        const value = await task(controller.signal);
        if (!mountedRef.current || runId !== runIdRef.current) return;
        setResponses(value);
        setStatus("done");
        logChecks(value, submitted, prior);
      } catch (err) {
        if (!mountedRef.current || runId !== runIdRef.current) return;
        if (controller.signal.aborted || (err as Error)?.name === "AbortError") {
          setStatus("aborted");
          return;
        }
        const failed: VerifyResponse[] = [
          { ok: false, error: err instanceof Error ? err.message : "Unable to verify media." },
        ];
        setResponses(failed);
        setStatus("done");
        logChecks(failed, submitted, prior);
      } finally {
        if (controllerRef.current === controller) controllerRef.current = null;
      }
    },
    [],
  );

  const checkFile = useCallback(
    (file: File, kind?: Modality, prior?: Prior) =>
      run(async (signal) => [await verifyFile(file, { kind, signal })], "file", prior),
    [run],
  );

  const checkFiles = useCallback(
    (
      items: { file: File; kind: Modality; hash?: string }[],
      prior?: Prior,
      prepare?: (signal: AbortSignal) => Promise<{ file: File; kind: Modality; hash?: string }[]>,
    ) =>
      run(
        async (signal) => {
          const list = prepare ? await prepare(signal) : items;
          const out: VerifyResponse[] = [];
          for (const it of list) {
            if (signal.aborted) throw new DOMException("aborted", "AbortError");
            out.push(await verifyFile(it.file, { kind: it.kind, hash: it.hash, signal }));
          }
          return out;
        },
        "file",
        prior,
      ),
    [run],
  );

  const checkUrl = useCallback(
    (url: string, options: { kind?: Modality; mediaUrl?: string; prior?: Prior } = {}) => {
      const { prior, ...rest } = options;
      return run(async (signal) => [await verifyUrl(url, { ...rest, signal })], "url", prior);
    },
    [run],
  );

  const checkPageMedia = useCallback(
    (urls: string[], kind?: Modality, prior?: Prior) =>
      run((signal) => verifyPageMedia(urls, { kind, signal }), "url", prior),
    [run],
  );


  const abort = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStatus((prev) => (prev === "verifying" ? "aborted" : prev));
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    runIdRef.current++;
    setStatus("idle");
    setResponses([]);
  }, []);

  return {
    status,
    responses,
    response: responses[0] ?? null,
    isVerifying: status === "verifying",
    checkFile,
    checkFiles,
    checkUrl,
    checkPageMedia,
    abort,
    reset,
  };
}
