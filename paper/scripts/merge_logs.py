"""Merge ClimaVAR usage logs from the API (Railway) and the web app (Lovable Cloud).

Every text check made on the website, app or widget is recorded twice: once by the
web app (Lovable) and once by the API (Railway), a few seconds apart. Partner
integrations (e.g. Globo) call the API directly and appear only in the Railway log.
Two records are treated as the same check when the text is identical (exact
characters) and the timestamps differ by at most WINDOW_S seconds.
"""
import pandas as pd

WINDOW_S = 30
SENSITIVE = ["client_ip", "user_agent", "ip_hash", "embedding"]

rail = pd.read_csv("data/raw/climavar_railway_logs.csv")
rail["created_at"] = pd.to_datetime(rail["created_at"], utc=True, format="mixed")

lov = pd.read_csv("data/raw/lovable_user_checks.csv", sep=";", low_memory=False)
lov = lov.drop(columns=[c for c in SENSITIVE if c in lov.columns])
lov["created_at"] = pd.to_datetime(lov["created_at"], utc=True, format="mixed")
lov["check_type"] = lov["check_type"].fillna("text")
lov_text = lov[lov["check_type"] == "text"].copy()
lov_img = lov[lov["check_type"] == "image"].copy()

# --- match Lovable text rows to Railway rows (same text, |dt| <= window) -------------
rail = rail.sort_values("created_at").reset_index(drop=True)
lov_text = lov_text.sort_values("created_at").reset_index(drop=True)
used = set()
match = {}
by_text = {t: g for t, g in rail.groupby("user_input")}
for i, row in lov_text.iterrows():
    cand = by_text.get(row["user_text"])
    if cand is None:
        continue
    dt = (cand["created_at"] - row["created_at"]).abs().dt.total_seconds()
    cand = cand[(dt <= WINDOW_S) & (~cand.index.isin(used))]
    if len(cand):
        j = (cand["created_at"] - row["created_at"]).abs().idxmin()
        used.add(j)
        match[i] = j

lov_text["rail_idx"] = lov_text.index.map(match)

def channel(acc):
    return {"oya_globo": "partner_globo", "loveable": "web_app", "keane": "developer"}.get(acc, "other")

# matched + Lovable-only
rows = []
for i, r in lov_text.iterrows():
    j = r["rail_idx"]
    rr = rail.loc[int(j)] if pd.notna(j) else None
    rows.append({
        "created_at": rr["created_at"] if rr is not None else r["created_at"],
        "text": r["user_text"],
        "verdict": rr["verdict"] if rr is not None else r["misclassification"],
        "answer": rr["llm_output"] if rr is not None else r["llm_response"],
        "channel": "web_app",
        "web_source": r["source"],
        "country_code": r["country_code"],
        "model_used": r["model_used"],
        "refused": r["refused"],
        "refusal_reason": r["refusal_reason"],
        "record": "both" if rr is not None else "lovable_only",
    })
# Railway-only
for j, rr in rail.drop(index=list(used)).iterrows():
    rows.append({
        "created_at": rr["created_at"], "text": rr["user_input"], "verdict": rr["verdict"],
        "answer": rr["llm_output"], "channel": channel(rr["api_account"]),
        "web_source": None, "country_code": None, "model_used": None,
        "refused": False, "refusal_reason": None, "record": "railway_only",
    })
checks = pd.DataFrame(rows).sort_values("created_at").reset_index(drop=True)
checks.to_csv("data/processed/text_checks_merged.csv", index=False)

img_cols = ["created_at", "result_type", "model_used", "refused", "refusal_reason", "country_code", "source"]
lov_img[img_cols].to_csv("data/processed/image_checks.csv", index=False)

print("railway rows:", len(rail), "| lovable text rows:", len(lov_text), "| matched pairs:", len(match))
print("merged unique text checks:", len(checks))
print(checks["record"].value_counts().to_string())
print(pd.crosstab(checks["channel"], checks["record"]).to_string())
