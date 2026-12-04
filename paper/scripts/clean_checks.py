"""Build the analysis dataset from the merged text checks.

Analysis window: from the start of the 2026 FIFA World Cup (11 June 2026) to the
export date. Test and repeated submissions are removed with two rules:
  A. exact duplicates: when the same text (exact characters) appears more than once,
     only the first occurrence is kept;
  B. quick repeats: when the same text after normalisation (lower case, no
     punctuation or extra spaces) is submitted again within REPEAT_MIN minutes,
     only the first one is kept.
  C. maintenance tests: checks sent during the infrastructure migration on
     24 Nov 2026 (09:00-10:45 local time) are removed.
  D. team tests: web app checks whose text contains "Interface review" or starts
     with "Test ", and web app checks sent during two team test sessions
     (16 Oct 2026 17:54-19:25 UTC and 23 Oct 2026 19:35-19:46 UTC), are removed.
Developer-account checks are excluded.
"""
import re
import pandas as pd

START = pd.Timestamp("2026-06-11", tz="America/Sao_Paulo")
WC_END = pd.Timestamp("2026-07-20", tz="America/Sao_Paulo")  # final on 19 July
REPEAT_MIN = 10
MAINT = (pd.Timestamp("2026-11-24 09:00", tz="America/Sao_Paulo"),
         pd.Timestamp("2026-11-24 10:45", tz="America/Sao_Paulo"))
TEST_SESSIONS = [  # web app team test sessions (UTC)
    (pd.Timestamp("2026-10-16 17:54", tz="UTC"), pd.Timestamp("2026-10-16 19:25", tz="UTC")),
    (pd.Timestamp("2026-10-23 19:35", tz="UTC"), pd.Timestamp("2026-10-23 19:46", tz="UTC")),
]

df = pd.read_csv("data/processed/text_checks_merged.csv")
df["created_at"] = pd.to_datetime(df["created_at"], utc=True, format="mixed")
df = df[df["channel"] != "developer"].sort_values("created_at").reset_index(drop=True)
n0 = len(df)
df = df[df["created_at"] >= START].reset_index(drop=True)
n_window = len(df)

# Rule A: exact duplicates
dup_a = df["text"].duplicated(keep="first")
df_a = df[~dup_a].reset_index(drop=True)

# Rule B: normalised repeats within REPEAT_MIN minutes
def norm(t):
    t = re.sub(r"[^\w\s]", "", str(t).lower(), flags=re.UNICODE)
    return re.sub(r"\s+", " ", t).strip()

df_a["norm"] = df_a["text"].map(norm)
drop_b = []
last_seen = {}
for i, r in df_a.iterrows():
    prev = last_seen.get(r["norm"])
    if prev is not None and (r["created_at"] - prev).total_seconds() <= REPEAT_MIN * 60:
        drop_b.append(i)
    else:
        last_seen[r["norm"]] = r["created_at"]
clean = df_a.drop(index=drop_b).drop(columns="norm").reset_index(drop=True)
in_maint = clean["created_at"].between(*MAINT)
n_maint = int(in_maint.sum())
clean = clean[~in_maint].reset_index(drop=True)

# Rule D: team tests
is_web = clean["channel"] == "web_app"
test_text = clean["text"].astype(str).str.contains("Interface review", regex=False) | \
    clean["text"].astype(str).str.startswith("Test ")
in_session = pd.Series(False, index=clean.index)
for a, b in TEST_SESSIONS:
    in_session |= clean["created_at"].between(a, b)
team_test = is_web & (test_text | in_session)
n_text_tests, n_session_tests = int((is_web & test_text).sum()), int((is_web & in_session & ~test_text).sum())
clean = clean[~team_test].reset_index(drop=True)

local = clean["created_at"].dt.tz_convert("America/Sao_Paulo")
clean["period"] = (local < WC_END).map({True: "world_cup", False: "post_world_cup"})
clean["outcome"] = clean["verdict"].map({0: "goal", 1: "red_card", 2: "yellow_card"}).fillna("refused")
clean.to_csv("data/processed/text_checks_analysis.csv", index=False)

print(f"all checks (no developer): {n0}")
print(f"in window from 11 Jun 2026: {n_window}")
print(f"removed by rule A (exact duplicates): {int(dup_a.sum())}")
print(f"removed by rule B (repeats within {REPEAT_MIN} min): {len(drop_b)}")
print(f"removed by rule C (migration tests): {n_maint}")
print(f"removed by rule D (team tests): {n_text_tests + n_session_tests}  "
      f"(test texts {n_text_tests}, test sessions {n_session_tests})")
print(f"analysis dataset: {len(clean)}  ({clean.created_at.min().date()} to {clean.created_at.max().date()})")
print(pd.crosstab(clean["period"], clean["channel"], margins=True).to_string())
print(pd.crosstab(clean["period"], clean["outcome"], margins=True).to_string())
