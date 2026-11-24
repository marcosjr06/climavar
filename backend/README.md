# ClimaVAR backend

ClimaVAR is an open-source climate fact-checker that answers like a football referee:
**GOAL** for accurate claims, **YELLOW CARD** for claims that need context, and
**RED CARD** for misinformation. It is available at [climavar.com](https://climavar.com)
and in the iOS and Android apps.

This repository contains the API that checks **text** claims. It is integrated with
[ClimateGPT](https://climategpt.ai) (Erasmus.AI), a climate-specialist language model,
and uses a general-purpose model for auxiliary steps and as a backup.

Supported languages: English, Portuguese, Spanish, Arabic and Turkish. The answer
always follows the language of the submitted text.

## Privacy

ClimaVAR stores no personal data. Each completed check records only the submitted
text, the answer, the verdict, the time, and which API account (the website or a
partner integration) made the call.

## API

| Endpoint | Purpose |
|---|---|
| `POST /api/misclassifications/check-misclassification/` | Check a claim (token required) |
| `POST /api/users/generate-token/` | Get an API token |
| `GET /api/docs/` | Interactive documentation |

Request:

```json
{ "text": "Climate change is a hoax.", "language": "english" }
```

Response:

```json
{
  "llm_response": "RED CARD! ...",
  "misinformation": 1,
  "references": [],
  "source": "climategpt"
}
```

`misinformation`: 0 = accurate, 1 = misinformation, 2 = partial / needs context.
`source`: `climategpt` (primary) or `backup`.

Partners interested in integrating ClimaVAR can get in touch through
[climavar.com](https://climavar.com).

## Project structure

```
config/                     Django settings and routes
misclassification/          Check endpoint, log model, tests
  pipeline/                 The fact-checking pipeline
    orchestrator.py         Step-by-step check
    prompts.py              All prompts in one place
    clients.py              ClimateGPT and general-purpose model clients
    language.py             Language detection and helpers
    constants.py            Verdicts, languages, referee calls, models
users/                      API accounts and tokens
```

## Running locally

```bash
pip install -r requirements.txt
cp env.example .env          # set APP_DEVELOPMENT=True and the API keys
python manage.py migrate
python manage.py test        # offline, no API keys needed
python manage.py runserver
```

## Deployment

Runs on Railway with PostgreSQL. The start command is in `Procfile`;
configuration comes from environment variables listed in `env.example`.

## Citation

If you use ClimaVAR, please cite:

> Oliveira Jr., M. A. de; Whiteman, G.; Nugroho, N. K.; Siwach, A.; Cavalheiro, G. G. H.
> **Red Cards for Climate Myths: introducing ClimaVAR, an AI-based Tool for Climate
> Disinformation Detection.** In: Anais do 53º SEMISH, Gramado/RS, SBC, 2026, p. 578-589.
> DOI: [10.5753/semish.2026.21813](https://doi.org/10.5753/semish.2026.21813)

## License

Apache License 2.0. Developed at UFRGS, with the University of Exeter (Nature and
Climate Impact Team) and UFPel.
