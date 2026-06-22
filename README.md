# AI Contract Review — Human-in-the-Loop Frontend

A single-page web frontend that drives a **Dify Workflow** app for AI-assisted contract
review with **human-in-the-loop (HITL)** approval steps. English UI. Frontend only — the
review workflow itself lives in Dify (requires **Dify v1.13.0+** for the Human Input node).

The browser never calls Dify directly. All traffic goes through a **same-origin `/api/*`
proxy** that injects the `Authorization` header server-side, which removes the three
blockers to a direct call: mixed content (HTTPS→HTTP), CORS, and key exposure.

> In this build the **API base URL + app key are entered in the UI** (top-bar Settings,
> persisted to `localStorage`) and forwarded to the proxy via `x-dify-base` / `x-dify-key`
> headers. The proxy turns those into the upstream URL + `Authorization`. Organizers who
> prefer to lock the values in can instead set `DIFY_API_BASE` / `DIFY_APP_KEY` env vars on
> the host — the headers fall back to them.

## Stack

React + Vite + TypeScript + Tailwind. PDF preview via `pdfjs-dist`; Markdown via
`marked` + `DOMPurify`. SSE parsed with `fetch` + `ReadableStream` (handles POST streams and
custom headers, which `EventSource` cannot).

## Local development

```bash
npm install
npm run dev          # http://localhost:5173
```

The Vite dev server mounts the same `/api/*` proxy as production (see
[vite-dev-proxy.ts](vite-dev-proxy.ts)), so dev behaves like the deployed app — including
live SSE streaming. Open the app, click **Configure API** (top right), enter the Dify base
URL (e.g. `http://47.254.19.152/v1`) and app key, and **Save**.

> The Dify host must be reachable from wherever the proxy runs — your machine in dev, the
> cloud function in production.

## Build

```bash
npm run build        # tsc + vite build → dist/
npm run preview
```

## Deploy (Vercel)

The proxy is a Vercel **Edge Function** at [api/[...path].ts](api/[...path].ts) — streaming
SSE through to the client without buffering.

1. Connect this repo to Vercel (or `vercel` CLI). Framework preset: **Vite**.
2. Build command `npm run build`, output dir `dist` (already set in
   [vercel.json](vercel.json)).
3. *(Optional)* set `DIFY_API_BASE` / `DIFY_APP_KEY` env vars to pre-fill the proxy; with
   this UI-driven build they're optional.
4. Deploy and share the URL. Attendees just open it — no install, no key entry needed if env
   vars are set; otherwise they enter the base/key once in Settings.

**Verify before a workshop:** run a contract end-to-end and confirm a HITL pause surfaces
**live** in the UI (the streaming proxy is the most error-prone part).

## How it maps to the Dify API

| UI action | Dify endpoint (CONTEXT §4) |
|---|---|
| Upload contract / reference files | `POST /files/upload` |
| AI Pre-Review | `POST /workflows/run` (streaming) |
| Follow run across pauses | `GET /workflow/{task_id}/events?continue_on_pause=true` |
| Render HITL form | `GET /form/human_input/{form_token}` |
| Approve / Reject / Confirm | `POST /form/human_input/{form_token}` |
| Download report file | `GET /api/_file?url=…` (proxy passthrough) |

### Start-node select values

Dropdown **labels** are English; the **values** sent to the API are the deployed workflow's
option strings (currently Chinese). The mapping is centralized in
[src/lib/mappings.ts](src/lib/mappings.ts) — if the workflow is redeployed with English
values, flip `USE_ENGLISH_VALUES = true`.

## Project layout

```
api/[...path].ts        Vercel Edge proxy (prod)
vite-dev-proxy.ts       Same proxy as Vite middleware (dev)
src/lib/                dify API client, SSE parser, mappings, settings, markdown
src/state/useWorkflow   run/submit/resume state machine
src/components/         TopBar, Upload, List, Info, WorkflowStatus, HitlForm, ContentViewer
```
