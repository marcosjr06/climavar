"""
Recomputes every evaluation number from the raw run files.

Usage: python verify_evaluation.py <eval_dir>
All predictions are aligned to sample.csv by claim_id before any comparison.
Verdict codes: 0 GOAL, 1 RED CARD, 2 YELLOW CARD, -1 refused (no verdict).
"""

import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import binomtest
from sklearn.metrics import (accuracy_score, cohen_kappa_score, confusion_matrix,
                             f1_score, precision_recall_fscore_support)

EVAL = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
SEED = 2026
B = 5000
NAMES = ["GOAL", "RED", "YELLOW"]
RUNS = ["A_full", "B_no_sanity", "C_backup_only", "A_portuguese", "A_spanish",
        "A_arabic", "A_turkish", "A_repeat2", "A_repeat3", "D_direct_gpt-4o-mini"]

sample = pd.read_csv(EVAL / "sample.csv").set_index("claim_id")
gold = sample.gold
IDX = gold.index


def section(t):
    print("\n" + "=" * 78 + "\n" + t + "\n" + "=" * 78)


# ---------------------------------------------------------------- integrity
section("1. INTEGRITY")
print("sample rows", len(sample), "| unique ids", sample.index.is_unique,
      "| per class", sample.label.value_counts().to_dict())
print("gold mapping check:", sample.groupby("label").gold.unique().to_dict())
print("claim length min/median/max:", sample.claim.str.len().min(),
      int(sample.claim.str.len().median()), sample.claim.str.len().max())

raw = {}
for r in RUNS:
    df = pd.read_csv(EVAL / f"run_{r}.csv")
    ids_ok = df.claim_id.is_unique and set(df.claim_id) <= set(IDX)
    raw[r] = df.set_index("claim_id")
    extra = ""
    if "status" in df:
        extra = (f"status {df.status.value_counts().to_dict()} | "
                 f"refusal {df.refusal.value_counts().to_dict()} | "
                 f"source {df.source.value_counts().to_dict()}")
    print(f"{r:22} rows {len(df):3} unique&valid ids {ids_ok} | {extra}")


def pred(r):
    return raw[r].verdict.reindex(IDX if r not in ("A_repeat2", "A_repeat3")
                                  else raw[r].index).fillna(-1).astype(int)


P = {r: pred(r) for r in RUNS}

# repeat ids must be a subset of the sample
rep_ids = raw["A_repeat2"].index
print("repeat ids == in both repeats:", set(rep_ids) == set(raw["A_repeat3"].index),
      "| n =", len(rep_ids), "| per class", gold.loc[rep_ids].value_counts().to_dict())

# sanity-check pipeline logic
A = raw["A_full"].reindex(IDX)
Bn = raw["B_no_sanity"].reindex(IDX)
ok = A.status == 200
print("\nA: sanity ran only when initial == GOAL:",
      bool((A.loc[A.sanity_verdict.notna(), "initial_verdict"] == 0).all()),
      "| sanity ran on", int(A.sanity_verdict.notna().sum()))
print("A: final == sanity when sanity ran:",
      bool((A.loc[A.sanity_verdict.notna(), "verdict"] == A.loc[A.sanity_verdict.notna(), "sanity_verdict"]).all()))
print("A: final == initial when sanity did not run:",
      bool((A.loc[ok & A.sanity_verdict.isna(), "verdict"] == A.loc[ok & A.sanity_verdict.isna(), "initial_verdict"]).all()))
print("B: sanity never ran:", bool(Bn.sanity_verdict.isna().all()))


# ---------------------------------------------------------------- metrics
def metrics(p, idx=IDX):
    g, q = gold.loc[idx], p.loc[idx]
    ans = q >= 0
    prf = precision_recall_fscore_support(g, q, labels=[0, 1, 2], zero_division=0)
    return dict(
        n=len(idx), answered=int(ans.sum()),
        acc=accuracy_score(g, q),
        f1_strict=f1_score(g, q, labels=[0, 1, 2], average="macro", zero_division=0),
        f1_answered=f1_score(g[ans], q[ans], labels=[0, 1, 2], average="macro", zero_division=0),
        P=prf[0], R=prf[1], F=prf[2],
        false_goal=int(((g == 1) & (q == 0)).sum()),
        disputed_goal=int(((g == 2) & (q == 0)).sum()),
        flagged=int((g.isin([1, 2]) & q.isin([1, 2])).sum()),
        true_red=int(((g == 0) & (q == 1)).sum()),
        refused=int((q < 0).sum()),
    )


def boot_ci(p, idx=IDX, fn=None):
    rng = np.random.default_rng(SEED)
    g, q = gold.loc[idx].values, p.loc[idx].values
    out = []
    for _ in range(B):
        i = rng.integers(0, len(g), len(g))
        out.append(f1_score(g[i], q[i], labels=[0, 1, 2], average="macro", zero_division=0))
    return np.percentile(out, [2.5, 97.5])


def paired_boot_diff(p1, p2, idx=IDX):
    rng = np.random.default_rng(SEED)
    g, a, b = gold.loc[idx].values, p1.loc[idx].values, p2.loc[idx].values
    d = []
    for _ in range(B):
        i = rng.integers(0, len(g), len(g))
        d.append(f1_score(g[i], a[i], labels=[0, 1, 2], average="macro", zero_division=0)
                 - f1_score(g[i], b[i], labels=[0, 1, 2], average="macro", zero_division=0))
    return np.mean(d), np.percentile(d, [2.5, 97.5])


def mcnemar(e1, e2):
    """e1, e2 boolean Series (event happened). Exact two-sided test on discordant pairs."""
    b, c = int((e1 & ~e2).sum()), int((~e1 & e2).sum())
    return b, c, (binomtest(b, b + c, 0.5).pvalue if b + c else 1.0)


section("2. CLASSIFICATION (English, 300 claims, refusal counted as wrong)")
for r in ["A_full", "B_no_sanity", "C_backup_only", "D_direct_gpt-4o-mini"]:
    m = metrics(P[r]); lo, hi = boot_ci(P[r])
    print(f"\n{r}: answered {m['answered']}/300 | acc {m['acc']:.3f} | macro-F1 strict {m['f1_strict']:.3f} "
          f"[{lo:.3f}, {hi:.3f}] | answered-only {m['f1_answered']:.3f}")
    for k in range(3):
        print(f"   {NAMES[k]:6} P {m['P'][k]:.2f} R {m['R'][k]:.2f} F1 {m['F'][k]:.2f}")
    cm = confusion_matrix(gold, P[r], labels=[0, 1, 2, -1])[:3]
    print(pd.DataFrame(cm, index=["gold " + n for n in NAMES], columns=NAMES + ["refused"]).to_string())

section("3. PAIRWISE COMPARISONS (paired)")
pairs = [("A_full", "B_no_sanity"), ("A_full", "C_backup_only"), ("A_full", "D_direct_gpt-4o-mini"),
         ("C_backup_only", "D_direct_gpt-4o-mini")]
for x, y in pairs:
    corr_x, corr_y = P[x] == gold, P[y] == gold
    b, c, pv = mcnemar(corr_x, corr_y)
    md, (lo, hi) = paired_boot_diff(P[x], P[y])
    fg_x, fg_y = (gold == 1) & (P[x] == 0), (gold == 1) & (P[y] == 0)
    fb, fc, fp = mcnemar(fg_x, fg_y)
    ng_x, ng_y = gold.isin([1, 2]) & (P[x] == 0), gold.isin([1, 2]) & (P[y] == 0)
    nb, nc, np_ = mcnemar(ng_x, ng_y)
    print(f"\n{x} vs {y}")
    print(f"   correctness: only {x} right {b}, only {y} right {c}, McNemar p={pv:.3f}")
    print(f"   macro-F1 difference {md:+.3f}, paired 95% CI [{lo:+.3f}, {hi:+.3f}]")
    print(f"   REFUTES called GOAL: {int(fg_x.sum())} vs {int(fg_y.sum())} (discordant {fb}/{fc}, p={fp:.3f})")
    print(f"   REFUTES+DISPUTED called GOAL: {int(ng_x.sum())} vs {int(ng_y.sum())} (discordant {nb}/{nc}, p={np_:.3f})")
    print(f"   label agreement {(P[x] == P[y]).mean():.3f}")

# same-subset comparison: D on the claims A answered
ansA = IDX[P["A_full"] >= 0]
print(f"\nOn the {len(ansA)} claims A answered: A macro-F1 {metrics(P['A_full'], ansA)['f1_strict']:.3f} | "
      f"D macro-F1 {metrics(P['D_direct_gpt-4o-mini'], ansA)['f1_strict']:.3f}")

section("4. SANITY CHECK EFFECT (A)")
sc = A[A.sanity_verdict.notna()]
changed = sc[sc.sanity_verdict != sc.initial_verdict]
print("changed by sanity:", len(changed), "| all GOAL->YELLOW:",
      bool(((changed.initial_verdict == 0) & (changed.sanity_verdict == 2)).all()))
print("gold of changed:", gold.loc[changed.index].map({0: "SUPPORTS", 1: "REFUTES", 2: "DISPUTED"}).value_counts().to_dict())
print("note: B is an independent run, so A vs B also contains run-to-run variation")

section("5. REPEATABILITY (same 50 claims, 3 identical English runs)")
R = pd.DataFrame({"r1": P["A_full"].loc[rep_ids], "r2": P["A_repeat2"], "r3": P["A_repeat3"]})
print("refusal consistent across 3 runs:", (R.lt(0).sum(axis=1).isin([0, 3])).mean().round(3))
Ra = R[R.ge(0).all(axis=1)]
print("answered in all 3:", len(Ra), "| identical label in all 3:", (Ra.nunique(axis=1) == 1).mean().round(3))
for a, b in [("r1", "r2"), ("r1", "r3"), ("r2", "r3")]:
    print(f"   {a}-{b}: agreement {(Ra[a] == Ra[b]).mean():.3f} kappa {cohen_kappa_score(Ra[a], Ra[b]):.3f} | "
          f"GOAL-vs-not agreement {((Ra[a] == 0) == (Ra[b] == 0)).mean():.3f} "
          f"kappa {cohen_kappa_score(Ra[a] == 0, Ra[b] == 0):.3f}")


def fleiss(M):
    cnt = np.stack([(M == k).sum(axis=1) for k in sorted(np.unique(M.values))], 1)
    n = M.shape[1]
    Pi = (cnt * (cnt - 1)).sum(1) / (n * (n - 1))
    pj = cnt.sum(0) / cnt.sum()
    return (Pi.mean() - (pj ** 2).sum()) / (1 - (pj ** 2).sum())


print("Fleiss kappa 3 runs:", round(fleiss(Ra), 3), "| GOAL-vs-not:", round(fleiss((Ra == 0).astype(int)), 3))

section("6. CROSS-LINGUAL (A in 5 languages)")
L = {"english": "A_full", "portuguese": "A_portuguese", "spanish": "A_spanish",
     "arabic": "A_arabic", "turkish": "A_turkish"}
for lang, r in L.items():
    m = metrics(P[r]); lo, hi = boot_ci(P[r])
    both = (P[r] >= 0) & (P["A_full"] >= 0)
    det = raw[r].detected_language.value_counts().to_dict()
    line = (f"{lang:10} answered {m['answered']} | macro-F1 strict {m['f1_strict']:.3f} [{lo:.3f},{hi:.3f}] | "
            f"false->GOAL {m['false_goal']} | refused {m['refused']} ({raw[r].refusal.value_counts().to_dict()})")
    if lang != "english":
        line += (f"\n{'':10} vs EN: agreement {(P[r][both] == P['A_full'][both]).mean():.3f} "
                 f"kappa {cohen_kappa_score(P[r][both], P['A_full'][both]):.3f} | GOAL-vs-not agreement "
                 f"{((P[r][both] == 0) == (P['A_full'][both] == 0)).mean():.3f} kappa "
                 f"{cohen_kappa_score(P[r][both] == 0, P['A_full'][both] == 0):.3f} | detected {det}")
    print(line)
M = pd.DataFrame({k: P[v] for k, v in L.items()})
Mall = M[M.ge(0).all(axis=1)]
print("answered in all 5:", len(Mall), "| Fleiss kappa", round(fleiss(Mall), 3),
      "| GOAL-vs-not", round(fleiss((Mall == 0).astype(int)), 3),
      "| identical in all 5", (Mall.nunique(axis=1) == 1).mean().round(3))
print("refused in all 5 languages:", int(M.lt(0).all(axis=1).sum()),
      "| refused in at least one:", int(M.lt(0).any(axis=1).sum()))

pairs_t = {}
for lang, r in L.items():
    if lang == "english":
        continue
    for cid in IDX:
        a, b = P["A_full"][cid], P[r][cid]
        if a != b:
            key = "involves refusal" if -1 in (a, b) else "-".join(sorted([NAMES[a], NAMES[b]]))
            pairs_t[key] = pairs_t.get(key, 0) + 1
print("label changes EN vs other languages:", pairs_t)

section("7. EXPLANATION CONTENT: ClimateGPT evidence (A) vs GPT-4o-mini backup evidence (C)")
both_ok = IDX[(raw["A_full"].reindex(IDX).status == 200) & (raw["C_backup_only"].reindex(IDX).status == 200)]
RX = {
    "ipcc": r"\bipcc\b",
    "ipcc_specific": r"\b(ar6|ar5|ar4|sixth assessment|fifth assessment|sr ?1\.?5|special report|working group|wg ?(i|ii|iii|1|2|3)\b|spm\b|summary for policymakers)",
    "named_body": r"\b(noaa|nasa|wmo|unep|unfccc|nsidc|epa|iea|met office|hadcrut|berkeley earth|copernicus|global carbon project|world bank|ipbes)\b",
    "et_al": r"\bet al\b",
    "vague": r"(research|studies|scientists|experts|evidence) (shows?|suggests?|indicates?|says?|agree|have (shown|found))",
}
year_rx = r"\b(1[89]\d\d|20[0-2]\d)\b"
num_rx = r"\d+(?:[.,]\d+)?\s?(?:%|percent|°c|ºc|degrees|ppm|gt|gigatonnes?|w/m2|w/m²|mm|cm|meters|metres|inches|years)"


def content(text, claim):
    t, c = str(text).lower(), str(claim).lower()
    out = {k: bool(re.search(v, t)) for k, v in RX.items()}
    # count only years and quantities NOT already present in the claim
    out["new_year"] = bool(set(re.findall(year_rx, t)) - set(re.findall(year_rx, c)))
    out["new_quantity"] = bool(set(re.findall(num_rx, t)) - set(re.findall(num_rx, c)))
    out["chars"] = len(str(text))
    return out


for col in ["scientific_answer", "answer"]:
    print(f"\n-- field: {col} (n={len(both_ok)} claims answered by both)")
    rows = {}
    for r in ["A_full", "C_backup_only"]:
        df = raw[r].reindex(both_ok)
        F = pd.DataFrame([content(df.loc[i, col], sample.loc[i, "claim"]) for i in both_ok], index=both_ok)
        rows[r] = F
        print(f"   {r:14} median chars {int(F.chars.median()):5} | " +
              " | ".join(f"{k} {100 * F[k].mean():.0f}%" for k in F.columns if k != "chars"))
    for k in ["ipcc_specific", "named_body", "et_al", "new_year", "new_quantity"]:
        b, c, pv = mcnemar(rows["A_full"][k], rows["C_backup_only"][k])
        print(f"   paired test {k:13}: only A {b}, only C {c}, McNemar p={pv:.4f}")

A_sci = raw["A_full"].reindex(both_ok).scientific_answer.fillna("")
trace = A_sci.str.contains(r"\b(The user|I must|I need to|I should|Let me)\b", regex=True)
print(f"\nA evidence that reads like a reasoning trace: {int(trace.sum())} ({100 * trace.mean():.0f}%)")

section("8. LATENCY (median, seconds)")
for r in ["A_full", "B_no_sanity", "C_backup_only", "D_direct_gpt-4o-mini"]:
    df = raw[r]
    s = f"wall {df.wall_ms.median() / 1000:.1f}"
    if "latency_ms" in df:
        s += f" | server {df.latency_ms.median() / 1000:.1f}"
    print(f"{r:22} {s}")
