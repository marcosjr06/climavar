# ClimaVAR: materials for the JBCS article

This folder contains the notebooks, scripts, data and figures used in the ClimaVAR
article submitted to the Journal of the Brazilian Computer Society (JBCS), an
extended version of the SEMISH 2026 paper (DOI [10.5753/semish.2026.21813](https://doi.org/10.5753/semish.2026.21813)).

All evaluation runs used release **v4.0.1** of this repository, called through the
API's evaluation mode (no logging, no cache).

## Structure

```
paper/
├── notebooks/
│   ├── 01_export_api_logs.ipynb    export of the API log (requires an admin token)
│   ├── 02_evaluation.ipynb         benchmark sample, translations, runs A to D, metrics
│   └── 03_usage_clustering.ipynb   thematic clustering of public checks and usage figures
├── scripts/
│   ├── merge_logs.py               merges the API log and the web application log
│   ├── clean_checks.py             cleaning rules (duplicates, repeats, team tests)
│   └── verify_evaluation.py        recomputes every number reported in the article
├── data/
│   ├── eval/                       benchmark sample, translations and raw output of every run
│   └── usage/                      anonymised public checks (June to November 2026) and clusters
└── figures/                        figures of the article and the code that draws Figure 1
```

## Data

### `data/eval/`

| File | Content |
|---|---|
| `sample.csv` | 300 Climate-FEVER claims, 100 per label (SUPPORTS, REFUTES, DISPUTED), seed 2026 |
| `translations.csv` | The same claims in Portuguese, Spanish, Arabic and Turkish (NLLB-200 distilled 600M) |
| `run_A_full.csv` | Configuration A: full system, English |
| `run_B_no_sanity.csv` | Configuration B: without the oversimplification check |
| `run_C_backup_only.csv` | Configuration C: backup path, without ClimateGPT |
| `run_D_direct_gpt-4o-mini.csv` | Configuration D: GPT-4o-mini queried directly |
| `run_A_portuguese.csv`, `run_A_spanish.csv`, `run_A_arabic.csv`, `run_A_turkish.csv` | Full system on the translated claims |
| `run_A_repeat2.csv`, `run_A_repeat3.csv` | Two repeated runs of configuration A on 50 claims |

Label mapping: SUPPORTS = 0 (goal), REFUTES = 1 (red card), DISPUTED = 2 (yellow card).
NOT_ENOUGH_INFO was excluded. Refused claims count as errors in the strict metrics.

### `data/usage/`

| File | Content |
|---|---|
| `text_checks_analysis.csv` | 330 public text checks, 11 June to 30 November 2026, after cleaning |
| `usage_clusters.csv` | The same checks with their cluster (1 to 6) |
| `usage_clusters_summary.csv` | Size and composition of each cluster |
| `usage_clusters_silhouette.csv` | Silhouette coefficient for k = 3 to 10 |

The usage data contain no names, e-mail addresses, IP addresses, IP hashes or
browser information. `country_code` is an approximate country inferred from the
browser time zone. Answers served from the 24-hour cache are not logged, so the
counts are a lower bound.

Cluster names used in the article: 1 Existence and causes of climate change;
2 Emissions, fossil fuels and pollution; 3 Weather, El Niño and extreme events;
4 Evidence of warming: temperature and oceans; 5 Explicit denial; 6 Ice, glaciers
and natural cycles.

## Reproducing the results

1. **Evaluation.** Open `notebooks/02_evaluation.ipynb` in Google Colab. Running the
   API calls again requires an administrator token for the ClimaVAR API (stored as
   the Colab secret `CLIMAVAR_TOKEN`) and an OpenAI key for configuration D; the
   metrics can be recomputed from the files in `data/eval/` without any key.
2. **Verification.** `python scripts/verify_evaluation.py` recomputes the numbers
   reported in the article from the raw files.
3. **Usage analysis.** Open `notebooks/03_usage_clustering.ipynb`. It reads
   `text_checks_analysis.csv`, clusters the claims and draws the usage figures.

The notebooks were written for Google Colab and read and write files in a Google
Drive folder; adjust the `OUT`/`OUT_DIR` paths to run them elsewhere.

## Licence

Code: Apache License 2.0 (see the repository's `LICENSE`). Climate-FEVER is
distributed by its authors (Diggelmann et al., 2020) under its own terms.
