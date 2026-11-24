# ClimaVAR web: reference snapshot

This repository documents the user-facing side of [ClimaVAR](https://climavar.com),
the open-source climate fact-checker that answers like a football referee
(**GOAL**, **YELLOW CARD**, **RED CARD**).

> **This is a reference snapshot, not a runnable project.** The website, the mobile
> app (`/app`) and the embeddable widget are built and hosted on
> [Lovable](https://lovable.dev) / Lovable Cloud, which provides the build pipeline,
> hosting, database and serverless functions. The files here are the parts that are
> specific to ClimaVAR, published so the system can be inspected and cited. Generic
> UI components, images, fonts and build configuration are omitted.
>
> The fully runnable component is the text fact-checking API:
> the `backend/` folder of this repository.

## Architecture

```
            Website / mobile app / widget  (Lovable, React + Vite + TypeScript)
                     │                                   │
          text claim │                                   │ image or link
                     ▼                                   ▼
   functions/check-misclassification          functions/verify-media
   (relay, rate limit, anonymous logging)     (synthetic-media detection + provenance)
                     │                                   │
                     ▼                                   ├─► Sightengine (primary detector)
        ClimaVAR API (backend/ folder)                   ├─► Reality Defender (optional fallback)
        ClimateGPT + GPT-4o-mini backup                  └─► Google Cloud Vision (where else
                                                              the picture appears)
```

## Contents

| Folder | What it is |
|---|---|
| `functions/check-misclassification` | Receives text checks from the site, app and widget, applies a daily rate limit, forwards the claim to the ClimaVAR API and records an anonymous row per check |
| `functions/verify-media` | Image check: refusals (transparent images, size, login-walled sites, daily budget), detection with fixed score thresholds, provenance lookup, and honesty rules (a clearing verdict is capped at moderate certainty; every result lists what it cannot establish) |
| `functions/checks-by-country` | Aggregated public counter of checks by country |
| `functions/submit-hallucination-report` | Receives "Flag result" reports from users |
| `database/migrations` | Database schema history (`zz_` files come from a second migration tool used later) |
| `frontend/pages` | Main screens: website (`Index`), widget (`Widget`, `Embed`), mobile check (`mobile/MobileCheck`), privacy page, and `Battery` (an unlisted operator page that runs a test battery against the image detector) |
| `frontend/components/verification` | Image check interface and verdict display |
| `frontend/lib/deepfake`, `frontend/lib/media` | Image check client, in-browser image preparation, verdict copy and translations |
| `frontend/contexts/LanguageContext.tsx` | Interface translations |
| `package.json` | Frontend dependencies, for reference |

## Privacy

No account is needed and no raw IP address is stored in the database. For each text
check the system keeps the submitted text, the verdict, the time, the channel (site,
app, widget, partner), the browser user agent, an approximate country inferred from
the browser time zone, and a salted one-way hash of the IP address used only for the
daily rate limit. For each image check it keeps only the type of check, the outcome or
refusal reason, the model that answered, and an approximate country from the network
request; the image itself, its URL, file name and dimensions are never stored.

Service keys (detectors, provenance search, API token) are stored as Lovable Cloud
secrets and are not part of this repository.


## License and citation

See the [main README](../README.md).
