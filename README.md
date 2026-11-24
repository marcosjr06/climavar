# ClimaVAR

**ClimaVAR** is an open-source climate fact-checker that answers like a football referee:
**GOAL** for accurate claims, **YELLOW CARD** for claims that need context, and
**RED CARD** for misinformation. It checks text claims and images, works in English,
Portuguese, Spanish, Arabic and Turkish, and is available at
[climavar.com](https://climavar.com), in the iOS and Android apps, and as an embeddable
widget and API for partners.

## Repository structure

| Folder | Contents |
|---|---|
| [`backend/`](backend/) | Text fact-checking API (Django REST). Integrated with ClimateGPT (Erasmus.AI), with a GPT-4o-mini backup. This is the component that runs in production and can be run anywhere. |
| [`web/`](web/) | Reference snapshot of the website, mobile app, widget and image check, built on Lovable. Documents the interface and the image verification pipeline; not a standalone runnable project. |
| `paper/` | Evaluation code, data and figures for the journal article (added separately). |

## Versions

| Version | Description |
|---|---|
| v1 | Prototype: CARDS classifier, retrieval-augmented generation over a curated knowledge base, GPT-4o-mini explanations (SEMISH 2026 paper) |
| v3 | ClimateGPT integration, three-class verdicts, multilingual support, backup pipeline |
| v4 | Image checking added to the web and mobile apps |

## Citation

If you use ClimaVAR, please cite:

> Oliveira Jr., M. A. de; Whiteman, G.; Nugroho, N. K.; Siwach, A.; Cavalheiro, G. G. H.
> **Red Cards for Climate Myths: introducing ClimaVAR, an AI-based Tool for Climate
> Disinformation Detection.** In: Anais do 53º SEMISH, Gramado/RS, SBC, 2026, p. 578-589.
> DOI: [10.5753/semish.2026.21813](https://doi.org/10.5753/semish.2026.21813)

## License

Apache License 2.0. Developed at UFRGS (Brazil), with the University of Exeter
(Nature and Climate Impact Team, UK) and UFPel (Brazil).
