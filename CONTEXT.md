# Context: AI Contract Review — Human-in-the-Loop Frontend

## 1. Goal

Build a single-page web frontend (English UI) that drives a **Dify Workflow** app for
AI-assisted contract review with **human-in-the-loop (HITL)** approval steps. This is an
English rebuild of an existing internal demo ("AI Contract Review – Human-Machine
Collaboration" / "合同管理一体化平台"). The backend workflow already exists in Dify; this
project is **frontend only**, talking to the Dify Service API.

The UI is a two-column dashboard. Left column = contract upload + contract list. Right
column = contract info / workflow trigger, live workflow status + inline HITL forms, and a
content viewer for the PDF and node outputs.

---

## 2. Backend: what we're talking to

- **Product:** Dify Workflow app (`mode: workflow`), running self-hosted.
- **Dify version requirement:** **v1.13.0 or newer** — the Human Input (HITL) node and its
  Service API only exist from 1.13.0 onward. Confirm the target instance is ≥1.13.0.
- **API base URL:** configurable, e.g. `http://47.254.19.152/v1` (the demo value). Treat as
  a setting, not a constant.
- **Auth:** Dify **app Service API key** (looks like `app-XXXXXXXX...`), sent as
  `Authorization: Bearer <app-key>`. In the demo it lives in a top-bar field with a "Save"
  button (persist to `localStorage`).
- **`user` identifier:** every call that involves a run (`run`, submit form, resume stream)
  must pass the **same** `user` string (e.g. a generated UUID per browser session). The
  resume/submit calls must match the user who created the run.

> ✅ **Decided deployment model (read §10 first):** this is for a **workshop with
> non-technical users on their own laptops over the internet**. There must be **no commands
> for end users** — they open a public URL. The app is a static site on a public host, and
> **all Dify calls go through a same-origin serverless proxy** (not directly from the
> browser). That proxy holds the API key server-side and makes CORS + mixed-content moot.
> Do **not** implement direct browser → Dify calls. See §10 for the full pattern.

---

## 3. The workflow being driven

Multi-step HITL contract review. Flow:

```
Start (upload + params)
  → Contract Text Extractor (document-extractor)
  → LLM Format Pre-Check
  → [HITL 1] Format Pre-Check          (Approve → continue / Reject → end)
  → LLM Key-Point Review
  → [HITL 2] Key-Point Review          (Approve → continue / Reject → end)
  → LLM Generate Review Rules
  → [HITL 3] Detailed Review            (Confirm → continue / Cancel → end)
  → LLM Execute Contract Review
  → Markdown ⮕ DOCX (tool)
  → Review Complete (end)              → final annotated DOCX + report
```

### 3.1 Start-node inputs (the `inputs` object on run)

| Variable | Type | Required | Notes |
|---|---|---|---|
| `contract_file` | file (document) | yes | `.pdf/.docx/.doc/.txt`. Sent as a file object (see §4.2). |
| `review_module` | select | yes | One of the module options below. |
| `review_perspective` | select | yes | Party A / Party B. |
| `reviewer_role` | select | yes | Finance / Legal / Project Manager / Technical Director / Compliance Officer. |
| `reference_materials` | file-list | no | Optional historical reference docs. |

> 🔴 **Critical config point:** the select **values** sent to the API must exactly match the
> option strings defined in the **deployed** workflow's Start node. In the current DSL those
> options are still **Chinese**. So the dropdown *labels* can be English, but each option
> must carry the deployed *value*. Provide a mapping table in one place so it's trivial to
> switch if the workflow is redeployed with English values.

English label → (current deployed value) mapping to use:

```
review_module:
  Financial Terms            -> 财务条款
  Intellectual Property      -> 知识产权
  Technical Terms            -> 技术条款
  Confidentiality            -> 保密条款
  Liability for Breach       -> 违约责任
  Dispute Resolution         -> 争议解决
review_perspective:
  Party A                    -> 甲方
  Party B                    -> 乙方
reviewer_role:
  Finance                    -> 财务
  Legal                      -> 法务
  Project Manager            -> 项目经理
  Technical Director         -> 技术总监
  Compliance Officer         -> 合规专员
```

### 3.2 The three HITL nodes (what the inline forms collect)

Don't hardcode these in UI logic — the form content/fields/buttons come back from the
**Get Human Input Form** API at runtime (see §4.4). Listed here for reference so you
understand the shape:

| Stage | Input fields (`output_variable_name`) | Action buttons (`id` → label) |
|---|---|---|
| HITL 1 – Format Pre-Check | `comment_1st` (paragraph) | `accept` → Approve · `reject` → Reject |
| HITL 2 – Key-Point Review | `comment_2sed` (paragraph) | `Approval` → Approve · `Rejection` → Reject |
| HITL 3 – Detailed Review | `extra_rules` (paragraph), `comment_3rd` (paragraph) | `confirm_review` → Confirm · `cancel_review` → Cancel |

### 3.3 Final outputs (on `workflow_finished`)

The end node returns: `annotated_contract` (file), `review_module`, `review_perspective`,
`reviewer_role`, and `files` (array of file — the generated **DOCX** report). The
Markdown body of the final report is the text output of the "Execute Contract Review" LLM
node (fed into the Markdown→DOCX tool). Use these to power the report download + the
"Final Review Report (Markdown)" option in the content viewer.

---

## 4. Dify Service API — exact contract

All endpoints are relative to the API base (e.g. `…/v1`) and use
`Authorization: Bearer <app-key>` unless noted. Verified against Dify docs (Workflow App API,
v1.13.0+).

### 4.1 Upload file
```
POST /files/upload          (multipart/form-data)
  fields: file=<binary>, user=<user>
→ 200 { "id": "<upload_file_id>", "name", "size", ... }
```

### 4.2 Run workflow (start the run, streaming)
```
POST /workflows/run
Content-Type: application/json
{
  "inputs": {
    "contract_file": {
      "type": "document",
      "transfer_method": "local_file",
      "upload_file_id": "<upload_file_id>"
    },
    "review_module": "财务条款",
    "review_perspective": "甲方",
    "reviewer_role": "财务",
    "reference_materials": [ /* optional array of the same file-object shape */ ]
  },
  "response_mode": "streaming",
  "user": "<user>"
}
→ text/event-stream (SSE). Each line: `data: {json}\n\n`
```
Capture from the stream: `workflow_run_id` and `task_id` (needed for resume/stop/poll).

**SSE event types to handle** (`event` field in each JSON payload):
- `workflow_started`
- `node_started` — has node `title`, `node_type`, `id`/`node_id`. Use for progress + log.
- `node_finished` — has node `title`, `outputs` (e.g. `{ text: "..." }` for LLM nodes).
  Collect LLM node outputs here to populate the content-viewer dropdown.
- `human_input_required` — **the pause signal.** Carries a **`form_token`**. Stop advancing
  progress, mark status "Waiting for Human Approval", and fetch the form (§4.4).
- `workflow_finished` — has final `outputs` (see §3.3). Mark "Completed", enable download.
- (also handle `error` / `ping`.)

> The original `/workflows/run` stream **closes after the first pause** by default. To follow
> everything after a submit, reconnect with the events endpoint (§4.6) using
> `continue_on_pause=true` so one stream survives all three HITL pauses.

### 4.3 (Alt) Poll run status
```
GET /workflows/run/{workflow_run_id}
→ 200 { status: "running|paused|succeeded|failed", outputs, ... }
```
Use as a fallback if SSE is blocked by the network.

### 4.4 Get Human Input Form  (after `human_input_required`)
```
GET /form/human_input/{form_token}
→ 200 {
  "form_content": "…markdown with upstream vars already substituted…",
  "inputs": [
    { "type": "paragraph"|"text_input",
      "output_variable_name": "comment_2sed",
      "default": { "type": "constant"|"variable", "value": "...", "selector": [] } }
  ],
  "resolved_default_values": { "comment_2sed": "需要重点关注…" },  // pre-fill values
  "user_actions": [
    { "id": "Approval", "title": "同意", "button_style": "default" },
    { "id": "Rejection", "title": "驳回", "button_style": "default" }
  ],
  "expiration_time": 1745510400  // unix seconds; form unusable after this
}
```
Render `form_content` as **Markdown**. Render one editable field per `inputs[]` entry,
pre-filled from `resolved_default_values`. Render one button per `user_actions[]` entry.

> Note: `form_content` and button titles may be Chinese (they come from the deployed
> workflow). If you want a fully English form UI, map the known action `id`s
> (`accept/reject/Approval/Rejection/confirm_review/cancel_review`) to English button labels,
> and optionally show the raw `form_content` as-is (it's AI-generated review text).

Error codes: `404 not_found`, `412 human_input_form_submitted` (someone already answered —
forms are one-shot), `412 human_input_form_expired`.

### 4.5 Submit Human Input Form
```
POST /form/human_input/{form_token}
Content-Type: application/json
{
  "inputs": { "comment_2sed": "<user's comment text>" },
  "action": "Approval",      // must equal one of the user_actions[].id
  "user": "<same user as the run>"
}
→ 200 {}   // workflow resumes asynchronously
```
After 200, open/continue the events stream (§4.6) to follow the rest.

### 4.6 Stream / resume workflow events
```
GET /workflow/{task_id}/events?user=<user>&include_state_snapshot=true&continue_on_pause=true
→ text/event-stream  (same event schemas as §4.2)
```
- `include_state_snapshot=true` → replays a summary of already-finished nodes so the UI can
  rebuild progress after a reconnect.
- `continue_on_pause=true` → keeps the stream open across **multiple** Human Input pauses
  (this workflow has 3), emitting a fresh `human_input_required` (new `form_token`) at each.
- For an already-finished run it emits a single `workflow_finished` and closes.

### 4.7 Stop a run (optional)
```
POST /workflows/tasks/{task_id}/stop   { "user": "<user>" }
```

---

## 5. Runtime state machine

```
IDLE ──upload──▶ CONTRACT_READY ──"AI Pre-Review"──▶ RUNNING
RUNNING ──node events──▶ RUNNING (progress++ , append log)
RUNNING ──human_input_required──▶ AWAITING_HUMAN (fetch+show form)
AWAITING_HUMAN ──submit(Approve/Confirm)──▶ RUNNING   (resume stream)
AWAITING_HUMAN ──submit(Reject/Cancel)──▶ ENDED_REJECTED (workflow hits a cancel-end node)
RUNNING ──workflow_finished──▶ COMPLETED (enable report download)
any ──error──▶ FAILED
```

Status badge labels (English): `Not Started`, `Review Running`, `Waiting for Human Approval`,
`Completed`, `Rejected`, `Failed`.

---

## 6. UI features (English rebuild of the 4 screenshots)

Top bar: app title **"Contract Management Platform"**, centered banner **"AI Contract Review
– Human-Machine Collaboration"**, and a settings area on the right with an **API key field**
+ **Save** button + the API base URL label.

### Feature 1 — Contract Upload  (left, top card "Contract Upload")
- Drag-and-drop zone: *"Drag a PDF/DOCX file here, or click to select"* + **Select File**
  button. Accept `.pdf,.doc,.docx,.txt`.
- On select: call **Upload File** (§4.1), keep the `upload_file_id`, add the contract to the
  list, show it in the content viewer (PDF preview), and mark info status "Pending Review".

### Feature 2 — Contract List  (left, bottom card "Contract List")
- List of uploaded contracts: filename, **status badge** (`Pending Review` / `Under Review` /
  `Completed`), and date.
- Selecting an item loads it into the info preview + content viewer.

### Feature 3 — Contract Info Preview + trigger  (right, top card "Contract Information Preview")
- Fields: **Contract Name**, **Approval Status**, **Submitter** ("Current User"),
  **Submit Time**, and a sync indicator (✅ **Synced** + **Re-sync**).
- **"AI Pre-Review"** button (top-right) = the trigger. Before running, the user picks the
  three Start params (Review Module / Review Perspective / Reviewer Role — see §3.1 dropdowns)
  and optional reference materials. Then call **Run Workflow** (§4.2).

### Feature 4 — Workflow status  (right, middle card "AI Contract Review Workflow")
- **Status badge** (top-right) per §5.
- **Progress bar**: "Review Progress N / N stages" — derive N from `node_finished` events
  (or the state snapshot on resume). Don't hardcode the node count.
- **Live log console**: timestamped lines like `[HH:MM:SS] ✅ Completed: <node title>` /
  `[HH:MM:SS] ▶ Started: <node title>`. **Use the `title` from each event** — do not hardcode
  node names (the deployed titles differ from the DSL; render whatever the API sends).
- When paused: the **inline HITL form** (Feature 5) renders inside/below this card.

### Feature 5 — HITL form + comment submission  (inline, when `AWAITING_HUMAN`)
- Header = current stage name. Body = rendered `form_content` (Markdown — it contains the
  AI review result + tables). Then the editable input field(s) from `inputs[]`
  (pre-filled from `resolved_default_values`), then the action buttons from `user_actions[]`.
- On button click → **Submit Human Input Form** (§4.5) with `{ inputs, action, user }`, then
  resume the events stream (§4.6). Handle the `412 already-submitted/expired` errors with a
  clear message.

### Feature 6 — Content / node-output viewer  (bottom card "Content Viewer")
- A **source dropdown** whose options are built dynamically:
  - **"Original Contract Preview"** → render the uploaded PDF (use **PDF.js**).
  - One option **per LLM node output** captured from `node_finished` (label by node title,
    e.g. "Execute Contract Review – Output") → render the `outputs.text` as Markdown.
  - **"Final Review Report (Markdown)"** (once finished) → render the final report Markdown,
    with a **Download** button for the generated DOCX (`workflow_finished.outputs.files[0]`)
    and/or a Markdown download.
- Render Markdown with a library (e.g. `marked` + sanitizer, or `react-markdown`); support
  tables (the risk-clause summary is a Markdown table).

---

## 7. Suggested tech stack

Constraint: end users run **no commands** — they open a public URL (see §10). The build is
a static bundle deployed to a static host; the host also runs the serverless proxy.

- **Recommended:** React + Vite + TypeScript + Tailwind, deployed to **Netlify, Vercel, or
  Cloudflare Pages**, with the proxy as a serverless function on the same host. React handles
  the heavy async state (SSE, multi-stage pauses, dynamic forms) far more cleanly than
  vanilla. Vite's static output drops straight onto any of those hosts.
- **Acceptable alternative:** a single self-contained `index.html` (vanilla JS + CDN
  `pdf.js` + CDN `marked`) served as a static file by the same host, still fronted by the
  serverless proxy. Simpler artifact, same deployment story.
- Either way: **the client only ever calls the same-origin `/api/*` proxy**, never Dify
  directly.
- Libraries: `pdfjs-dist` (PDF preview), `marked`/`react-markdown` + `DOMPurify`
  (Markdown render), native `fetch` + `ReadableStream` for SSE parsing (or
  `@microsoft/fetch-event-source`). Note plain `EventSource` can't send custom headers — but
  with the proxy the browser doesn't send `Authorization` anyway (the proxy adds it), so
  `EventSource` against the proxy is viable for GET streams; fetch-based SSE still works for
  POST streams.

### SSE parsing note
`EventSource` cannot set `Authorization`. Use `fetch()` with a `ReadableStream` reader (or
`fetch-event-source`) to stream `text/event-stream`, split on `\n\n`, strip the `data: `
prefix, and `JSON.parse` each chunk.

---

## 8. Config / settings

- **Server-side (proxy env vars, NOT in the browser):** Dify API base URL, Dify app API key.
- **Client-side (safe to ship):** the `user` id (auto-generate + persist to `localStorage`),
  and the three Start-param dropdowns with the label→value map (§3.1) in one editable place.
- The original demo's top-bar "API key + Save" field is **removed** for the workshop build —
  the key lives in the proxy, so attendees never see or enter it.

---

## 9. Open questions for the user to confirm

1. Should the Start-node select **values** stay Chinese (current deployed workflow) or will
   the workflow be redeployed with English option values? (Decides the §3.1 mapping.)
2. Which static host — Netlify, Vercel, or Cloudflare Pages? (All work; pick one for the
   exact proxy/function syntax. **Verify SSE/streaming responses are supported** on the
   chosen host — see §10.)
3. Is the Dify instance confirmed to be **≥ v1.13.0** with a Celery worker on the
   `workflow_based_app_execution` queue (required for HITL resume on self-hosted)?
4. Is `47.254.19.152` reachable from the chosen host's servers (the proxy runs in the cloud,
   not on the workshop network)? If it's only reachable inside a private network, the public
   proxy won't reach it — flag early.
5. Should the `form_content` and AI-generated review text be shown as-is (often Chinese) or
   machine-translated to English in the UI?

---

## 10. Workshop deployment (decided: public host + serverless proxy)

**End-user experience:** open one public URL (e.g. `https://contract-review.netlify.app`).
No install, no command, no API key entry. Works on any attendee's laptop/browser.

**Architecture:**
```
attendee browser  ──HTTPS──▶  static site + serverless proxy (same origin)  ──HTTP──▶  Dify (47.254.19.152/v1)
   (no API key)                /api/*  (adds Authorization, forwards)
```

**Why the proxy is mandatory (not optional) here — three independent blockers it removes:**
1. **Mixed content:** the site is served over **HTTPS**; Dify is plain **HTTP at an IP**.
   Browsers hard-block HTTPS→HTTP requests. A direct browser call fails on this alone. The
   browser→proxy leg is HTTPS; the proxy→Dify leg is server-to-server (no mixed-content rule).
2. **CORS:** browser→Dify is cross-origin and would need Dify CORS changes per host. The
   browser→proxy call is **same-origin**, so CORS never applies.
3. **API key exposure:** the key sits in the proxy's env var, never shipped to the client.

**Proxy requirements:**
- Mount at `/api/*` on the same origin as the static site. Map `/api/<path>` →
  `http://47.254.19.152/v1/<path>`, injecting `Authorization: Bearer <DIFY_APP_KEY>` from an
  env var. Pass through method, query string, JSON body, and multipart bodies (for
  `/files/upload`).
- 🔴 **Must stream SSE, not buffer it.** The `/workflows/run` and `/workflow/{task_id}/events`
  endpoints return `text/event-stream`. The proxy has to pipe the upstream response body
  straight through to the client as it arrives (and not set a buffering/transform that
  collects the whole body). On Vercel/Netlify use a streaming-capable function (Edge runtime
  or a Response built from the upstream `ReadableStream`); Cloudflare Pages Functions stream
  by default. **This is the most error-prone part — verify a pause actually surfaces in the
  UI live, end to end, before the workshop.**
- Forward upstream non-200s (e.g. the `412` form-expired/already-submitted) faithfully so the
  UI can show the right message.

**Deploy flow (one-time, by the organizer — not the attendees):**
- Connect the repo to the chosen host (or drag-and-drop the build folder).
- Set env vars: `DIFY_API_BASE=http://47.254.19.152/v1`, `DIFY_APP_KEY=app-…`.
- Build command `npm run build`, publish the static output dir; functions auto-deploy.
- Share the resulting URL. Done — attendees just click it.

**Fallback if `47.254.19.152` is NOT reachable from the public cloud** (e.g. it's
LAN-only): host both the static site and proxy on a machine that can reach it (still a
one-time setup by the organizer), and give attendees that URL instead. Same code, different
host. (Decided network model is "their own laptops over the internet," so the cloud host is
the default; this is only a contingency.)