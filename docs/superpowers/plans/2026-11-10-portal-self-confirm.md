# People confirm their own entries (P4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Status: for the operator's review — not to be built until the decisions below are answered.** P4 touches sign-in
> and the private people file, so it waits for a yes (brief, 2026-11-10).

**Goal:** A person opens a private link, sees the entries the portal holds about them, and answers each one — *right / fix / not me* — and once for themselves — *name me / don't name me*; their answers come back into the instance and the dashes clear without the operator chasing each card.

**Architecture:** Builds on P1+P3 (`portals/<name>.yaml`, `portal build`, `portal publish`, the Pages middleware). Each person in the people file gets an opaque `confirm_id`; `portal links` signs a link per person (HMAC, the secret only in the host's secrets and the operator's password manager). `portal build` adds a small confirm page and one data file per person, which the middleware serves only to a valid link. An answer is stored by the middleware in a Cloudflare KV namespace. `portal answers` pulls the answers, checks each signature again, shows a summary, and with `--apply` writes the people file (and, per decision D3, the entries' consent fields), then deletes what it applied.

**Tech Stack:** TypeScript (tsx), `yaml`'s Document API (keeps comments and order when writing the people file), Web Crypto HMAC-SHA256 (same code path in Node and in the Pages runtime), Cloudflare Pages Functions + KV, wrangler behind an injected runner (as `publish` does).

**Spec:** `docs/agent-plans/2026-11-10-portals-made-easy.md` §P4 (four sentences: the spec is thin, so the decisions below are the operator's to take before this plan is final).

## Decisions for the operator (answer before building)

| # | Question | Options | Recommendation |
|---|---|---|---|
| D1 | How does a person prove who they are? | (a) a signed link sent privately by the operator; (b) wallet sign-in (SIWE, as the Hub does); (c) an emailed magic link | **(a)** — most of the RKC's people have no wallet; email sending is a new service; a link the operator sends in the chat the person already uses is the habit today ("tell Luiz in the RKC chat"). (b) can be added later for people with wallets. |
| D2 | Where do answers land? | (a) Cloudflare KV on the share, pulled by `portal answers`; (b) a hosted Hub endpoint that writes the file directly; (c) a form that emails the operator | **(a)** — the Hub is never exposed (standing rule), and (c) keeps the operator in the loop. KV keeps the private people file on the operator's machine; nothing private is written in the cloud except the answers themselves (no handles). |
| D3 | The dashes on project / call / idea cards come from the *entry's* consent field (`lead_consent`, `host_consent`, `proposer_consent` + `consent_note` in the canon), not the people file. When the right person answers "right", may `portal answers --apply` set that entry's consent? | (a) yes, automatically, consent fields only — `maturity`/`last_reviewed` untouched, so nothing becomes public without the operator's review; (b) no, write a proposed patch for the operator | **(a)** — it is what "the dashes clear without the operator" needs, and the public view still waits for the review. The brief's rule "people never on kms entries" holds: only a consent value and a note ("confirmed by the lead via the portal link, <date>") are written, never a person. |
| D4 | Who runs `portal answers --apply`? | (a) the operator, by hand, then `portal publish`; (b) a schedule | **(a)** for v1. |
| D5 | The confirm page is visual. | Per the working rule: a throwaway sketch first, the operator's yes, then one build. | Task 4 starts with the sketch. |

## Global Constraints

- People never on kms entries; a person handle never in output (files served, KV values, logs, errors, links). A link carries only `confirm_id` (16 random bytes, hex) and an expiry.
- Never print the people file. `portal links` writes the links to `data/private/portal-links-<name>.tsv` (mode 0600, gitignored by the instance) and prints only a count.
- Credentials and the confirm secret are never in the repo or files: `CONFIRM_SECRET` lives in the Pages project's secrets and, at run time, in the operator's environment (from the password manager). Tests use fakes.
- Writing the people file: atomic (write a temp file, rename), keeps comments and order (`yaml` Document API), refuses if the file changed since it was read (hash check), and never runs from a test against a real instance.
- Never deploy, publish, or call wrangler for real without the operator's go; every command that reaches Cloudflare has `--dry-run` and an injected runner.
- The RKC portal's existing page must not change (P1's golden still passes); the confirm page is a new file.
- The repo is public: no home paths, worktree paths, private repo names or real addresses in committed files.

## Review Focus

1. **A forged, altered or expired link** must get nothing: not the person's entries, not a write. (Task 2, Task 3.)
2. **One person's link** must never show or change another person's entries. (Task 3, Task 5.)
3. **An answer for an entry the person no longer holds** (the people file changed since the link was made) must be skipped and reported, not applied to someone else's role. (Task 5.)
4. **The people file edited by hand while answers are pending** must not be overwritten: the apply refuses and says so. (Task 1, Task 5.)
5. **A "fix" with free text** must never reach the public model or the share; it goes to a private review file only. (Task 5.)

---

## File map

| File | Responsibility |
|---|---|
| `server/portal/peopleWrite.ts` (new) | patch the people file safely (Document API, atomic, hash-guarded) |
| `server/portal/confirmToken.ts` (new) | sign / verify a link token (Web Crypto; the middleware embeds the same verify) |
| `server/portal/confirmData.ts` (new) | per-person confirm data: the entries a person holds, with names and states, no handle |
| `server/portal/middleware.ts` | confirm routes: `GET /confirm`, `GET /api/confirm/me`, `POST /api/confirm/answer`; `confirm-data/*` refused directly |
| `server/portal/site.ts` | assemble `site/confirm.html` and `site/confirm-data/<confirm_id>.json` when the config enables confirm |
| `server/portal/answers.ts` (new) | pull answers from KV, verify, summarise, apply |
| `server/portal/config.ts` | `confirm: { enabled, expires_days, kv_namespace_id }` |
| `scripts/portal.ts` | `portal links <name>`, `portal answers <name> [--apply] [--dry-run]` |
| `docs/PORTALS.md` | the confirm flow and its one-time host setup (KV namespace + binding `CONFIRM_ANSWERS`, secret `CONFIRM_SECRET`) |

---

### Task 1: Write the people file safely, and give each person a confirm id

**Files:** Create `server/portal/peopleWrite.ts`, `tests/portal/peopleWrite.test.ts`.

**Interfaces — produces:**
- `export interface PeoplePatch { index: number; set?: Partial<{ consent_status: 'yes' | 'no' | 'unasked'; consent_note: string; confirm_id: string }>; dropRole?: { on: string; role: string } }`
- `export function readPeopleForWrite(repo: string, rel: string): { doc: Document; hash: string; file: PeopleFile }`
- `export function writePeople(repo: string, rel: string, expectHash: string, patches: PeoplePatch[]): { applied: number }` — throws `the people file changed since it was read; nothing was written` when the file's sha256 is not `expectHash`; writes via temp + rename; comments, key order and untouched people byte-for-byte unchanged.
- `export function ensureConfirmIds(repo: string, rel: string): { added: number }` — gives every person without one a `confirm_id` (16 random bytes, hex).

- [ ] Tests (temp copy of `tests/fixtures/portal/data/private/people.yaml` with a comment added): a patch sets `consent_status` and keeps the comment and every other line; `dropRole` removes exactly that role; a stale hash refuses and the file is unchanged; `ensureConfirmIds` adds ids once (second run adds 0) and ids are 32 hex chars, unique; `readPeople` still accepts the file. RED → implement → GREEN → commit.

### Task 2: Link tokens

**Files:** Create `server/portal/confirmToken.ts`, `tests/portal/confirmToken.test.ts`.

**Interfaces — produces:**
- Token: `base64url("<confirm_id>.<expiresUnixSeconds>") + "." + base64url(HMAC-SHA256(secret, "<confirm_id>.<expiresUnixSeconds>"))`.
- `export async function signToken(secret: string, confirmId: string, expires: Date): Promise<string>`
- `export async function verifyToken(secret: string, token: string, now: Date): Promise<{ ok: true; confirmId: string } | { ok: false; why: 'malformed' | 'signature' | 'expired' }>` — constant-time compare; a secret shorter than 32 characters is refused at sign and verify.
- `export const VERIFY_SOURCE: string` — the same verify as plain JS text for the middleware (one implementation, embedded; a test runs both on the same vectors).

- [ ] Tests: round trip; one changed character in either half → `signature`; past expiry → `expired`; garbage → `malformed`; short secret refused; `VERIFY_SOURCE` agrees with `verifyToken` on 6 vectors. RED → GREEN → commit.

### Task 3: What a person sees, and the routes that serve it

**Files:** Create `server/portal/confirmData.ts`; modify `server/portal/middleware.ts`, `server/portal/site.ts`, `server/portal/config.ts`; tests `tests/portal/confirmData.test.ts`, `tests/portal/middleware.confirm.test.ts`.

**Interfaces — produces:**
- Config: `confirm?: { enabled: boolean; expires_days: number /* default 30 */; kv_namespace_id: string }` (validated like every other key).
- `export interface ConfirmData { title: string; named: 'yes' | 'no' | 'unasked'; entries: { on: string; name: string; kind: string; role: string; confirmed: boolean }[] }`
- `export function confirmDataOf(model: PortalModel /* members */, people: PeopleFile): Map<string /* confirm_id */, ConfirmData>` — only people with a `confirm_id` and at least one role on an entry the members model shows; names from the model; no handle, contact, full name or affiliation. Each file passes `sanitise`'s handle check before it is written.
- Site (when `confirm.enabled`): `site/confirm.html` (Task 4's page), `site/confirm-data/<confirm_id>.json`.
- Middleware (both audiences, before the members login): `GET /confirm` → the page (the token stays in the query; no login needed); `GET /api/confirm/me?t=<token>` → verify with `env.CONFIRM_SECRET`, then that person's file via `env.ASSETS`; `POST /api/confirm/answer` with JSON `{ t, named?, answers: { on, answer: 'right'|'fix'|'not-me', note? }[] }` (≤ 8 KB, ≤ 100 answers, note ≤ 500 chars) → verify, then `env.CONFIRM_ANSWERS.put("<confirm_id>/<isoNow>", body-without-token)`; any direct request under `/confirm-data/` → 404 for everyone. No `CONFIRM_SECRET` or no KV binding → every confirm route 503 "confirm is not set up". The members login still guards every other path.

- [ ] Tests: two people, each token gets only their own file; a token for A cannot post for B (the key is A's id); forged / expired → 401 and no `put`; oversize → 413; `/confirm-data/x.json` → 404 with and without the members login; files contain no `HANDLES`; with confirm disabled the site has no `confirm*` files. RED → GREEN → commit.

### Task 4: The confirm page — sketch first

- [ ] **Sketch** (throwaway, git-ignored): the page at 390 and 1440 px, for one person with three entries (one unconfirmed); show it to the operator; build only after the yes.
- [ ] **Build** `site/confirm.html`: a self-contained page (inline CSS/JS, the portal's tokens and type), reads `t` from the query, fetches `/api/confirm/me`, lists the entries with *Right / Fix / Not me* per entry and *Name me / Don't name me* once, posts once, then says what happens next ("the curators apply answers before the next update"). Works without the members login; keyboard and screen-reader checks as the portal's (`e2e:a11y` pattern); copy reviewed with the operator.

### Task 5: Pull and apply answers

**Files:** Create `server/portal/answers.ts`, `tests/portal/answers.test.ts`; modify `scripts/portal.ts`.

**Interfaces — produces:**
- `export interface AnswerDeps { kv: { list(): Promise<string[]>; get(key: string): Promise<string | null>; delete(key: string): Promise<void> }; env: Record<string, string | undefined>; log: (line: string) => void }` and `wranglerKv(run, namespaceId)` implementing it with `npx wrangler kv key list|get|delete --namespace-id <id> --remote` (cwd-free, no credential arguments).
- `export async function pullAnswers(opts: { repo; name?; config?; apply: boolean; dryRun: boolean }, deps: AnswerDeps): Promise<{ people: number; applied: number; skipped: { reason: string }[]; fixes: number }>`
  - For each person: the latest answer wins; earlier keys for the same person are deleted only with `--apply`.
  - Verify: the stored body carries no token, so the key's `confirm_id` must exist in the people file; unknown id → skipped ("no such person").
  - `named: yes` → `consent_status: yes`, `consent_note: "confirmed by themselves via the portal link, <date>"`, clears nothing else; `named: no` → `consent_status: no`.
  - `right` on an entry the person still holds → (D3a) the entry's consent field for that role (`lead`→`lead_consent`, host of a call→`host_consent`, `proposer`→`proposer_consent`) set to `'yes'` with `consent_note`; other roles: nothing on the entry. Entry files are patched with the Document API like the people file (atomic, hash-guarded).
  - `not-me` → drop that role from the person (Task 1 `dropRole`).
  - `fix` → appended to `data/private/portal-fixes-<name>.yaml` (`{ person_index, on, note, at }`), never elsewhere.
  - An answer for a role the person no longer holds → skipped with a reason; the people file changed since the summary → refuse (Task 1).
  - Without `--apply`: print counts by kind only (people, rights, not-mes, fixes, skipped) — never titles, notes or handles.
- CLI: `portal links <name> [--write-ids] [--days n]` (ensures ids with `--write-ids`, writes the TSV, prints the count) and `portal answers <name> [--apply] [--dry-run]`.

- [ ] Tests with a fake KV and a temp instance: each answer kind; latest wins; unknown id skipped; stale role skipped; stale people file refused, nothing written; fixes only in the private file; the summary contains no title, note or handle; `--dry-run` lists and deletes nothing. RED → GREEN → commit.

### Task 6: Docs and host setup

- [ ] `docs/PORTALS.md`: "People confirm their own entries" — what a person sees, how the operator makes and sends links (`portal links`), how answers come back (`portal answers`, then `portal publish`), what each answer does, and the one-time host setup by hand (create a KV namespace, bind it to the Pages project as `CONFIRM_ANSWERS`, put `CONFIRM_SECRET` (32+ chars, from the password manager) with `npx wrangler pages secret put CONFIRM_SECRET --project-name <project>`, add `confirm:` to the portal config). Placeholder names only.

## After the tasks (controller)
P1 golden still passes; full admin suite once; a dry run of `portal links` and `portal answers` against a copy of the demo instance (never the demo itself); whole-branch review; status to the operator. No deploy without the operator's go.
