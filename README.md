# Pulse: real-user performance & error monitoring

**Live demo:** https://pulse-rum-monitor.netlify.app/demo (no sign-up needed)

Pulse shows how fast a website really is for its visitors, which deploy made it slower, and what's crashing, with AI suggesting the fix. Add one `<script>` tag to any site and you get:

- **Core Web Vitals from real visits** (LCP, INP, CLS, plus FCP and TTFB) at the 75th percentile, split by device, browser, country, connection and page, with the element behind each slow metric (for example `img.product-hero` and which part of its loading took longest).
- **Deploy tracking:** every release is marked on the charts, and the **Releases** tab compares any two deploys: which metrics and pages got slower, which errors are new and which are gone.
- **JavaScript errors grouped into issues** (like Sentry), with the clicks, page changes, requests and console warnings that happened before each one, and resolve/ignore/regression tracking.
- **AI "explain & fix":** Claude reads the numbers behind a metric, an error or a release comparison and suggests concrete fixes with a code example.
- **Alerts to Discord or Slack** when a Core Web Vital goes over its budget (and recovers), when a new error appears, and when a fixed error comes back.
- **Live view:** visitors right now on a world map, with page views arriving every 10 seconds.
- **README badges** like `LCP p75 · 1.94 s · good` for public dashboards.
- Dark mode, mobile layout, shareable public dashboards.

The public demo is a **simulated** online store (clearly labelled): it ships a deploy every 5 days, and every fourth deploy adds a slow hero image and a crash that the next deploy fixes, so the charts, release comparison and alert history always have a story to show.

## How it works

```
your site ──<script src="/pulse.js">──► POST /api/collect ──► MongoDB ──► dashboard (React)
             web-vitals + errors           Origin check,         p75 via           charts, releases,
             + breadcrumbs, sendBeacon     bot filter, sampling  $percentile       alerts, AI
```

| Part | What it does |
|---|---|
| `sdk/pulse.js` | The tracking script, about 7 kB gzipped. Uses `web-vitals` (attribution build), tracks SPA route changes, captures errors with breadcrumbs, and sends batches with `sendBeacon` (no CORS preflight, survives page unload). No cookies; the session id lives in `sessionStorage`. |
| `server/routes/collect.js` + `server/ingest.js` | Accepts beacons only from the site's own domains, drops bots, applies sampling, normalises paths (`/products/123` → `/products/:id`) and fingerprints errors (type + normalised message + top frame) into issues. |
| `server/routes/stats.js`, `releases.js`, `issues.js`, `live.js` | Aggregations: 75th percentiles with MongoDB's `$percentile`, the previous period for comparison, attribution, breakdowns and release diffs. |
| `server/alerts.js` | Budget checks on the last 24 hours (hourly scheduled function) that alert on crossing a budget, not every hour; issue alerts at ingest. Webhooks are limited to Discord and Slack URLs. |
| `server/ai.js` | Claude (`claude-opus-5-5`) with structured outputs. Answers are cached, and public dashboards have a daily cap. Error messages from visitors are treated as untrusted data in the prompt. |
| `server/simulate.js` | The demo store's traffic generator, run through the same ingest code as real beacons and topped up lazily. |
| `client/` | React 18 + Vite + Tailwind. Hand-built SVG charts with tooltips and table views, Leaflet for the map, and route-level code splitting (the first load is about 68 kB of JS gzipped). |

Raw events expire after 62 days (MongoDB TTL indexes), so a 30-day view can still be compared with the 30 days before.

## Stack

React 18, Vite, Tailwind CSS, Leaflet · Node.js, Express on Netlify Functions (plus one scheduled function) · MongoDB Atlas with Mongoose · `web-vitals` · Anthropic Claude API

## Run it locally

```bash
npm install && npm --prefix client install
cp .env.example .env          # MONGO_URL, MONGO_DB, JWT_SECRET (ANTHROPIC_API_KEY optional)
npm run seed                  # builds the demo store: 62 days of simulated traffic (~1-2 min)
npm run build:sdk             # builds client/public/pulse.js
npm run dev:server            # API on :4100
npm run dev:client            # dashboard on :5173
```

Without `ANTHROPIC_API_KEY`, everything works except the AI explanations, which say they're switched off.

## Add it to a site

Create a site in the dashboard, then paste into the `<head>`:

```html
<script defer src="https://pulse-rum-monitor.netlify.app/pulse.js" data-key="pk_…" data-release="1.4.2"></script>
```

`data-release` is optional but recommended: it ties regressions to the deploy that caused them. Errors your app catches itself can be reported with `window.Pulse?.captureError(error)`.

---

A portfolio project by [Rahul Yadav](https://my-portfoliosite07.netlify.app).
