// src/pages/Battery.tsx
//
// Unlisted operator instrument. Runs a specificity battery against the existing
// verify-media detector and reports exactly what came back — nothing inferred,
// nothing stored, nothing linked from the site.

import { useCallback, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { verifyFile, verifyUrl } from "@/lib/deepfake/client";
import { fetchProvenance } from "@/lib/deepfake/nextSteps";
import { assessDiscrepancy, type DiscrepancyState } from "@/lib/deepfake/discrepancy";
import { VERDICT_COPY, type DetectionResult, type Verdict } from "@/lib/deepfake/types";

const MAX_ITEMS = 20;
const PAUSE_MS = 1500;

type QueueItem =
  | { id: string; kind: "url"; url: string; caption: string }
  | { id: string; kind: "file"; file: File; caption: string };

interface Row {
  id: string;
  index: number;
  label: string;
  title: string;
  result: DetectionResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  provenanceCount: number | null;
  provenanceTitles: string[];
  discrepancy: DiscrepancyState | null;
}

const em = "—";

const shortenUrl = (url: string) => {
  try {
    const u = new URL(url);
    const last = u.pathname.split("/").filter(Boolean).pop();
    return last ? `${u.host}/${last}` : u.host;
  } catch {
    return url;
  }
};

const pct2 = (n: number) => (Number.isFinite(n) ? `${(n * 100).toFixed(2)}%` : em);

const scoreClass = (score: number) => {
  if (!Number.isFinite(score)) return "text-muted-foreground";
  if (score < 0.25) return "text-emerald-600 dark:text-emerald-400";
  if (score < 0.5) return "text-amber-600 dark:text-amber-400";
  return "text-destructive";
};

const signalsText = (result: DetectionResult) =>
  result.signals && result.signals.length
    ? result.signals.map((s) => `${s.label}: ${s.score}`).join(", ")
    : "no signals returned";

const discrepancyText = (d: DiscrepancyState | null) => {
  if (!d) return em;
  return d.status === "worth-checking" ? `worth-checking (${d.reason})` : d.status;
};

const Battery = () => {
  const [urlText, setUrlText] = useState("");
  const [items, setItems] = useState<QueueItem[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [ops, setOps] = useState(0);
  const [copied, setCopied] = useState(false);
  const stopRef = useRef(false);

  const addUrls = useCallback(() => {
    const lines = urlText
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, MAX_ITEMS);
    setItems((prev) =>
      [
        ...prev,
        ...lines.map((url, i) => ({
          id: `u${Date.now()}-${i}`,
          kind: "url" as const,
          url,
          caption: "",
        })),
      ].slice(0, MAX_ITEMS),
    );
    setUrlText("");
  }, [urlText]);

  const addFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const picked = Array.from(files).slice(0, MAX_ITEMS);
    setItems((prev) =>
      [
        ...prev,
        ...picked.map((file, i) => ({
          id: `f${Date.now()}-${i}`,
          kind: "file" as const,
          file,
          caption: "",
        })),
      ].slice(0, MAX_ITEMS),
    );
  }, []);

  const setCaption = (id: string, caption: string) =>
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, caption } : it)));

  const clearAll = () => {
    setItems([]);
    setRows([]);
    setOps(0);
    setUrlText("");
  };

  const run = useCallback(async () => {
    if (running || items.length === 0) return;
    stopRef.current = false;
    setRunning(true);
    setRows([]);
    setOps(0);

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const label = item.kind === "url" ? shortenUrl(item.url) : item.file.name;
      const title = item.kind === "url" ? item.url : item.file.name;

      const row: Row = {
        id: item.id,
        index: i + 1,
        label,
        title,
        result: null,
        errorCode: null,
        errorMessage: null,
        provenanceCount: null,
        provenanceTitles: [],
        discrepancy: null,
      };

      const response =
        item.kind === "url"
          ? await verifyUrl(item.url, { kind: "image" })
          : await verifyFile(item.file, { kind: "image" });

      if (response.ok && "result" in response) {
        row.result = response.result;
        setOps((n) => n + 2);

        if (item.kind === "url") {
          const prov = await fetchProvenance(response.result.analysedUrl || item.url);
          if (prov.status === "found") {
            setOps((n) => n + 1);
            row.provenanceCount = prov.pages.length;
            row.provenanceTitles = prov.pages
              .map((p) => p.title ?? "")
              .filter(Boolean)
              .slice(0, 3);
            const caption = item.caption.trim();
            if (caption) {
              row.discrepancy = assessDiscrepancy({
                caption,
                pageTitles: prov.pages.map((p) => p.title ?? ""),
                labels: prov.labels,
              });
            }
          } else if (prov.status === "none") {
            setOps((n) => n + 1);
            row.provenanceCount = 0;
          }
        }
      } else if (response.ok === false) {
        row.errorCode = response.code ?? null;
        row.errorMessage = response.error ?? null;
      }


      setRows((prev) => [...prev, row]);

      if (stopRef.current) break;
      if (i < items.length - 1) await new Promise((r) => setTimeout(r, PAUSE_MS));
    }

    setRunning(false);
  }, [items, running]);

  const anySimulated = useMemo(() => rows.some((r) => r.result?.simulated), [rows]);

  const exportTsv = async () => {
    const header = [
      "#",
      "Item",
      "Raw score",
      "Verdict",
      "Certainty",
      "Decisiveness",
      "Signals",
      "Simulated",
      "Provider/model",
      "Latency ms",
      "Provenance pages",
      "Discrepancy",
      "Error",
    ].join("\t");

    const body = rows.map((r) =>
      [
        r.index,
        r.title,
        r.result ? `${(r.result.score * 100).toFixed(2)}%` : em,
        r.result ? r.result.verdict : em,
        r.result ? r.result.certainty : em,
        r.result ? r.result.decisiveness : em,
        r.result ? signalsText(r.result) : em,
        r.result ? String(r.result.simulated) : em,
        r.result ? `${r.result.provider} / ${r.result.model}` : em,
        r.result ? r.result.latencyMs : em,
        r.provenanceCount ?? em,
        discrepancyText(r.discrepancy),
        r.errorCode || r.errorMessage ? `${r.errorCode ?? em}: ${r.errorMessage ?? em}` : em,
      ].join("\t"),
    );

    const tsv = [header, ...body, `estimated operations spent this session\t${ops}`].join("\n");
    await navigator.clipboard.writeText(tsv);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Helmet>
        <title>Detector specificity battery — operator use</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <main className="mx-auto w-full max-w-6xl px-4 py-10 space-y-8">
        <h1 className="text-2xl font-semibold">Detector specificity battery — operator use</h1>

        <section className="space-y-3">
          <label className="text-sm font-medium" htmlFor="battery-urls">
            URLs, one per line (max {MAX_ITEMS})
          </label>
          <Textarea
            id="battery-urls"
            rows={5}
            value={urlText}
            onChange={(e) => setUrlText(e.target.value)}
            placeholder="https://…"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" onClick={addUrls} disabled={running}>
              Add URLs
            </Button>
            <Input
              type="file"
              accept="image/*"
              multiple
              disabled={running}
              onChange={(e) => addFiles(e.target.files)}
              className="max-w-sm"
            />
          </div>
        </section>

        {items.length > 0 && (
          <section className="space-y-2">
            <p className="text-sm text-muted-foreground">Queue ({items.length})</p>
            {items.map((it, i) => (
              <div key={it.id} className="flex flex-wrap items-center gap-3 text-sm">
                <span className="w-6 text-muted-foreground">{i + 1}</span>
                <span
                  className="max-w-xs truncate"
                  title={it.kind === "url" ? it.url : it.file.name}
                >
                  {it.kind === "url" ? shortenUrl(it.url) : it.file.name}
                </span>
                <Input
                  value={it.caption}
                  disabled={running}
                  onChange={(e) => setCaption(it.id, e.target.value)}
                  placeholder="caption (optional)"
                  className="max-w-md"
                />
              </div>
            ))}
          </section>
        )}

        <section className="flex flex-wrap items-center gap-3">
          <Button type="button" onClick={run} disabled={running || items.length === 0}>
            Run queue
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              stopRef.current = true;
            }}
            disabled={!running}
          >
            Stop
          </Button>
          <Button type="button" variant="outline" onClick={clearAll} disabled={running}>
            Clear
          </Button>
          <Button type="button" variant="outline" onClick={exportTsv} disabled={rows.length === 0}>
            {copied ? "Copied" : "Export TSV"}
          </Button>
          <span className="text-sm text-muted-foreground">
            estimated operations spent this session: {ops}
          </span>
        </section>

        {anySimulated && (
          <p className="rounded-md border border-destructive p-3 text-sm text-destructive">
            One or more items did not reach a live detection model. Those rows are not measurements
            and must not be recorded.
          </p>
        )}

        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1100px] border-collapse text-xs">
              <thead>
                <tr className="border-b text-left">
                  {[
                    "#",
                    "Item",
                    "Raw score",
                    "Verdict",
                    "Certainty",
                    "Decisiveness",
                    "Signals",
                    "Simulated",
                    "Provider / model",
                    "Latency",
                    "Provenance pages",
                    "Discrepancy",
                    "Error",
                  ].map((h) => (
                    <th key={h} className="px-2 py-2 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const sim = Boolean(r.result?.simulated);
                  return (
                    <tr
                      key={r.id}
                      className={`border-b align-top ${sim ? "text-destructive" : ""}`}
                    >
                      <td className="px-2 py-2">{r.index}</td>
                      <td className="max-w-[180px] truncate px-2 py-2" title={r.title}>
                        {r.label}
                      </td>
                      <td
                        className={`px-2 py-2 font-mono ${sim ? "" : r.result ? scoreClass(r.result.score) : ""}`}
                      >
                        {r.result ? `${(r.result.score * 100).toFixed(2)}%` : em}
                      </td>
                      <td className="px-2 py-2">
                        {r.result ? (
                          <>
                            <div>{r.result.verdict}</div>
                            <div className="text-[10px] text-muted-foreground">
                              {VERDICT_COPY[r.result.verdict as Verdict]?.title ?? em}
                            </div>
                          </>
                        ) : (
                          em
                        )}
                      </td>
                      <td className="px-2 py-2">{r.result ? r.result.certainty : em}</td>
                      <td className="px-2 py-2 font-mono">
                        {r.result && Number.isFinite(r.result.decisiveness)
                          ? r.result.decisiveness.toFixed(2)
                          : em}
                      </td>
                      <td className="max-w-[220px] px-2 py-2">
                        {r.result ? signalsText(r.result) : em}
                      </td>
                      <td className="px-2 py-2">
                        {r.result ? (sim ? "VOID" : "false") : em}
                      </td>
                      <td className="px-2 py-2">
                        {r.result ? `${r.result.provider} / ${r.result.model}` : em}
                      </td>
                      <td className="px-2 py-2 font-mono">
                        {r.result ? `${r.result.latencyMs}` : em}
                      </td>
                      <td className="px-2 py-2">
                        {r.provenanceCount === null ? (
                          em
                        ) : (
                          <details>
                            <summary className="cursor-pointer">{r.provenanceCount}</summary>
                            <ul className="mt-1 space-y-0.5">
                              {r.provenanceTitles.length ? (
                                r.provenanceTitles.map((t) => <li key={t}>{t}</li>)
                              ) : (
                                <li>{em}</li>
                              )}
                            </ul>
                          </details>
                        )}
                      </td>
                      <td className="px-2 py-2">{discrepancyText(r.discrepancy)}</td>
                      <td className="max-w-[200px] px-2 py-2">
                        {r.errorCode || r.errorMessage
                          ? `${r.errorCode ?? em}: ${r.errorMessage ?? em}`
                          : em}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
};

export default Battery;
