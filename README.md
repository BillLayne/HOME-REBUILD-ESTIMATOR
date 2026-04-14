# Home Rebuild Estimator

Standalone Cloudflare Pages app for estimating whole-home rebuild cost.

## What it does

- Calculates a recommended dwelling rebuild estimate from square footage, structure, finish selections, and site complexity
- Lets users upload room and exterior photos or take photos on their phone
- Converts iPhone HEIC and HEIF photos to JPEG in the browser before analysis
- Sends room and exterior images to a Cloudflare Pages Function that uses OpenAI vision to estimate visible attached construction features and finish level
- Produces a styled print and PDF report with the uploaded images and AI itemized observations

## Local setup

1. Install dependencies:

```bash
npm install
```

2. Copy `.dev.vars.example` to `.dev.vars` and add your OpenAI API key.

3. Start local development:

```bash
npm run dev
```

## Deploy

Create a Cloudflare Pages project named `home-rebuild-estimator` and set:

- Build command: none
- Build output directory: `public`
- Production branch: `main`
- Environment variable: `OPENAI_API_KEY`
- Optional environment variable: `OPENAI_MODEL`

If you deploy with Wrangler instead of the dashboard:

```bash
npm run deploy
```
