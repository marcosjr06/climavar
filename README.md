# ClimaVAR

**ClimaVAR** is an open-source climate misinformation-checker that answers like a football referee:
**GOAL** for accurate claims, **YELLOW CARD** for claims that are partly true or need context, and
**RED CARD** for misinformation, each followed by a short explanation in the language of the claim.
It checks text claims and images, works in English, Portuguese, Spanish, Arabic and Turkish, and is
available at [climavar.com](https://climavar.com), in the iOS and Android apps, and as an embeddable
widget and API for partners.

## Repository structure

| Folder | Contents |
|---|---|
| [`backend/`](backend/) | Text misinformation-checking API (Django REST). Integrated with ClimateGPT (Erasmus.AI), with a GPT-4o-mini backup. This is the component that runs in production and can be run anywhere. |
| [`web/`](web/) | Reference snapshot of the website, mobile app, widget and image check, built on Lovable. Documents the interface and the image verification pipeline; not a standalone runnable project. |
| [`paper/`](paper/) | Notebooks, scripts, data and figures for the JBCS article: benchmark evaluation (Climate-FEVER, ablation, five languages, repeated runs), anonymised public checks from June to November 2026 and their thematic clustering. See [`paper/README.md`](paper/README.md). |

## Versions

| Version | Description |
|---|---|
| v1 | Prototype: CARDS classifier, retrieval-augmented generation over a curated knowledge base, GPT-4o-mini explanations (SEMISH 2026 paper) |
| v2 | Same architecture as v1, with refined prompt engineering |
| v3 | ClimateGPT integration, three-level verdicts, multilingual support, backup pipeline |
| v4 | Image checking added to the web and mobile apps |

Releases: **v4.0.0** reorganised the code into a single repository; **v4.0.1** uses the complete
ClimateGPT text when its final answer is cut by the token limit. v4.0.1 is the version evaluated
in the JBCS article.

## Citation

If you use ClimaVAR, please cite:

> Oliveira Jr., M. A. de; Whiteman, G.; Nugroho, N. K.; Siwach, A.; Cavalheiro, G. G. H.
> **Red Cards for Climate Myths: introducing ClimaVAR, an AI-based Tool for Climate
> Disinformation Detection.** In: Anais do 53º SEMISH, Gramado/RS, SBC, 2026, p. 578-589.
> DOI: [10.5753/semish.2026.21813](https://doi.org/10.5753/semish.2026.21813)

An extended version, with the evaluation in [`paper/`](paper/), has been submitted to the
*Journal of the Brazilian Computer Society* (JBCS).

## License

Apache License 2.0. Developed at UFRGS (Brazil), with the University of Exeter
(Nature and Climate Impact Team, UK) and UFPel (Brazil).
