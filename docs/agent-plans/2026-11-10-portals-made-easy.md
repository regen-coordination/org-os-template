# Portals made easy — from a hand-built page to a generated one

> Status: proposed (2026-11-10), by Luiz with Claude, after shipping the Regen Knowledge Commons portal
> (feat/portal-projects, iterations 4a–4o). Pick up when the RKC group's reaction is in.

## Why this plan

A portal is meant to be easy to generate and to keep up to date. Each portal is a view over an instance's records:
who builds what, where it lives, how it connects, what is public. The RKC portal proved the idea, but building it was
not easy. It took about 15 design rounds on two hand-made drawings (a board and a radial). Each round was a code
change, a full test run and a review.

What held up, and is the reason to keep going:
- **Every element is a record.** Projects, people, organisations, calls, funds and docs all come from the knowledge
  base. Nothing on the page is typed in by hand.
- **Consent decides publication.** A person is named publicly only once they say yes; the members' preview shows
  everything, with unconfirmed entries labelled.
- **One model, many views.** The same portal model feeds the board, the radial, the lists and the public page.

What made it hard:
1. **The views were designed while being built.** The direction only emerged from seeing each version, so every
   "not like this" cost a full build.
2. **The drawings were bespoke code.** The radial's layout and the board's placement and line routing are about 1,000+
   hand-written lines. "Space it more" or "move people bottom-left" meant changing code, not a setting.
3. **The data and the sharing step weren't there yet.** People's roles, consent, `brings`, the links between
   organisations, and the clean-and-publish-behind-a-login step were all invented along the way. That work is done once
   and is reusable now.

## The plan — four pieces

### P1 · A portal is a config file, not code
Add `portal.yaml` (or a `portals:` block in `federation.yaml`) to the instance:
- `centre`: the record the portal is about (e.g. `organization/regen-knowledge-commons`);
- `include` / `exclude`: which homes, kinds and records it takes in (by id, kind or relation depth from the centre);
- `views`: an ordered list from a small standard set (`board`, `network`, `list`, `funding`, `docs`, `participate`),
  each with a few options (grouping, what is quiet at rest, which toggles exist);
- `audiences`: `public` / `members`, with what each one shows;
- `copy`: title, headline, the confirm line.

`org-os portal build <name>` renders it. A second portal for another group is a second config, not a fork of the page.

### P2 · Generated layout, then arranged by hand
- The board and network views get a first layout from a standard engine (ELK or dagre: layered or force-directed,
  orthogonal edge routing). No bespoke routers.
- A person then drags frames and cards where they belong on the canvas. The positions are saved back into the config
  (`layout: { pins: { <id>: [x, y] } }`), so the arrangement survives regeneration and new records land near what they
  connect to.
- This turns "space it more / put this near that" into a five-minute edit by the person who has the picture in mind.
  The operator already works this way in tldraw, so it fits the habit.

### P3 · Publish in one command
`org-os portal publish <name> --audience members` folds the steps done by hand for the RKC share into one guarded
command:
1. Build the model for the chosen audience.
2. Clean it: drop private fields and group-only docs, check that no person handle appears, and refuse to publish if
   anything fails.
3. Assemble the static page.
4. Deploy it to the configured host (Cloudflare Pages first).
5. Check the login: without it every path is refused, with it every path loads.
6. Print the link.

Credentials stay in the host's secrets and the operator's password manager, never in the repo. The RKC
`share-pipeline/` (sanitiser, middleware, steps) is the starting implementation.

### P4 · People confirm their own entries
A small self-serve step replaces chasing every dashed card. A signed link or a sign-in shows each person their entries
and lets them answer "right / fix / not me / don't name me". Their answer writes the consent and confirmation back to
the private people file. The dashes then clear without the operator in the loop.

## Order and size
1. **P1 + P3 first.** They make the existing views reusable and shareable. A second group's portal should take an
   afternoon.
2. **P2 next.** It is the biggest win for how the board feels, and it retires the bespoke layout code.
3. **P4 when a second group adopts.** It matters once the operator isn't the only curator.

## Working rules learned from the RKC build
- **Sketch first, then build.** For anything visual: a quick throwaway mockup, the operator's yes, then one build.
- **Light gates for visual tweaks.** Type check, focused tests and screenshots per round. The full suite and the
  accessibility and keyboard checks run once before publishing.
- **Fewer, generic views.** A one-off view, like the RKC radial, is built only when a group asks for one and the
  standard views can't say it.

## Inputs
- RKC portal spec and ledger: the operator's private work instance `.superpowers/sdd/2026-11-05-rkc-portal-projects/` (rulings R1–R75, iteration
  briefs and reports, `share-pipeline/`).
- Code: `packages/admin/app/src/portal/` (`portal.ts` model, `board.ts`, `rim*.ts`), `packages/admin/app/src/map/`
  (HouseMap, layers, route).
