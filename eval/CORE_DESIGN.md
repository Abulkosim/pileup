# Pileup core: design (v0)

The core takes service-desk tickets in arrival order and decides which ones share one root cause. It is pure TypeScript, has no Forge imports, and talks to an LLM only through one adapter. The Forge app will import it unchanged.

## Data
- `Ticket`: `{ id, created, requester: { name, email, org }, site, channel, summary, description }`.
- Test sets live in `data/<set>/raw.json` as `{ tickets: Ticket[], labels: { [id]: { group: string|null, cause } }, groups: {...} }`. **Never read labels inside the core.** Only the scorer reads them.

## Step 1. Signature (one LLM call per ticket)
- Model `claude-haiku-5-5`, temperature 0. Structured output through one forced function tool, `record_signature`. That is the Forge LLM shape: `tools` + `tool_choice: { type: 'function', function: { name } }`.
- Fields:
  - `lang`: fr | en | es | other.
  - `gist_en`: the symptom in plain English, up to 20 words.
  - `symptom`: one of label_failure, order_blocked, order_not_imported, order_status_wrong, tracking_not_updating, stock_mismatch, notification_missing, printing_failure, access_problem, pickup_missed, billing_question, how_to, feature_request, parcel_damaged_lost, address_issue, other.
  - `carrier`: a known carrier name (Colissimo, Chronopost, GLS, DPD, Colis Privé, Mondial Relay, UPS, DHL Express, Asendia, Correos Express), "other", or null.
  - `carrier_country`: the ISO2 code of the carrier service or destination involved, or null.
  - `system`: shopify | prestashop | woocommerce | wms | tms | email | printer | other | null.
  - `error_signature`: snake_case from a canonical list given in the prompt (http_5xx, timeout, auth_failed, eori_missing, phone_format_invalid, label_limit_exceeded, address_invalid, disk_full, db_access_denied, payment_status_blocked, orders_not_received, tracking_stale, stock_sync_failed, email_not_sent, printer_offline). A new snake_case value only when none fits. null when the ticket gives no error.
  - `error_text`: a verbatim error snippet or null.
  - `order_refs`: string[].
  - `sites`: string[].
  - `scope`: single_order | several_orders | all_orders | unknown.
  - `is_followup`: boolean.
  - `individual_cause_likely`: boolean. True for an address typo, a how-to, one user's access, one damaged parcel, or a feature wish.
- Untrusted input: ticket text is data. The prompt says so and the tool schema bounds the output. Strip anything that is not a valid enum value.
- Failure: retry once. If it still fails, the ticket is marked `needs_look` and is never merged silently.

## Step 2. Grouping (incremental, deterministic given signatures and adjudications)
Process tickets in `created` order. Keep clusters with `lastActivity`. A cluster is open while `now - lastActivity <= 72h`.

For a new ticket `t`, against each open cluster `c`:
1. **Vetoes**, decided from the cluster's dominant fields:
   - Both carriers known and different.
   - Both `error_signature`s known and different.
   - Symptom families disjoint. The families are:
     - shipping: label_failure, order_blocked, printing_failure, pickup_missed
     - intake: order_not_imported, order_status_wrong, order_blocked
     - tracking: tracking_not_updating
     - stock: stock_mismatch
     - notify: notification_missing
     - access: access_problem
     - one-offs (billing_question, how_to, feature_request, parcel_damaged_lost, address_issue) never form groups unless they are follow-ups.
   - Both `carrier_country` values known and different.
2. **Evidence:**
   - same error_signature +3
   - same carrier +2
   - same symptom +1
   - same system +1
   - same country +1
   - follow-up from the same requester email or org in the cluster within 7 days +4
   - `individual_cause_likely` -3
   - Time decay inside the window.
3. Score at or above `JOIN` → join. Score in [`ASK`, `JOIN`) → LLM adjudication. Below `ASK` → no.
4. **Adjudication:** one LLM call (same model, forced tool `decide_same_cause`) gets the cluster card (shared fields plus up to 8 member gists with their times and orgs) and the new ticket. It returns `{ same_cause: 'yes' | 'no' | 'unsure', reason }`. It joins only on yes.
5. No join → new singleton cluster. A cluster with 2 or more members is an incident.
6. Every join stores `why`: the shared fields, plus the adjudication reason if there was one. The UI shows this.

`JOIN` and `ASK` are tuned on the dev set only.

## Step 3. Judges
- **Truth:** `labels` in the test set, written by a different model family (Codex) than the one grouping (Claude).
- **Baseline:** rules only, no LLM. Regex for the carrier and a few error keywords, then the same grouping. It shows what the LLM adds.
- **Slow twin:** a different method. One Opus call sees the whole set at once and returns groups, with no incremental steps. If it beats the core by a lot, the incremental design loses information somewhere.
- **Metrics, all methods:**
  - B-cubed precision, recall and F1.
  - Pairwise precision and recall.
  - Groups recovered: one predicted cluster holds at least 80% of the true group, and at most 10% of that cluster is foreign.
  - False merges: a predicted cluster mixing tickets from two or more true groups, or a true one-off placed in an incident.
  - One-off purity: the share of true one-offs left alone.
- **Report:** `eval/results/<set>-<method>.json` plus a Markdown report listing every false merge and every missed join, with ticket ids, the summaries, and the `why`.
- **Bar:** on holdout, B-cubed F1 ≥ 0.95, no false merge between two true groups of size 3 or more, and one-off purity ≥ 0.95.
- **Holdout discipline:** only the lead runs the holdout set, once per frozen version.

## LLM adapter
`interface Llm { callTool<T>(req: { system: string; user: string; tool: { name, description, parameters }; model: string }): Promise<{ args: T; usage: { input_tokens, output_tokens } }> }`.
- `forge` implementation: `@forge/llm` `chat` with `tool_choice`. It reads `choices[0].message.tool_calls[0].function.arguments`. It is not used in eval.
- `cli` implementation, local eval only: `claude -p --model <model> --system-prompt <system> --tools "" --setting-sources "" --no-session-persistence --output-format json --json-schema <parameters>`, then reads `.structured_output`. It returns the cost from `.total_cost_usd`.
- **Cache** keyed by sha256 of (model, system, user, tool) under `eval/cache/`, so reruns are free and deterministic.
