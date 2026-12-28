# The second 02:17

**A local Knolo pack for deciding when an agent needs one more fact.**

A print shop changes ink on the night its clocks go back. A ticket shows **02:17**. The agent retrieves the correct bulletin and verifies its receipt. Which ink goes on the press?

| Ticket | Possible UTC submission times | Safe response |
|---|---|---|
| 02:16, offset missing | 00:16 and 01:16 | Use **INDIGO** either way |
| 02:17, offset missing | 00:17 and 01:17 | **ASK** which occurrence |
| 02:17, UTC+02:00 | 00:17 | Use **INDIGO** |
| 02:17, UTC+01:00 | 01:17 | Use **AMBER** |
| 03:00, UTC+02:00 | None under the shop clock | **REVIEW** the ticket |

The difference between the first two rows is one minute. Both labels are ambiguous. Only the second ambiguity affects the action.

## Try it locally

Node 22 or later and npm. Tested on Node 24.24.0. Installation uses the npm registry or a populated cache. All tests run locally with temporary homes, synthetic documents and a stdio MCP server. No login, model, API key, host configuration or network service is required for replay.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run decide -- 02:16
npm run decide -- 02:17
npm run decide -- 02:17 120
npm run decide -- 02:17 60
npm run rebuild
```

The optional argument is the ticket's recorded offset in minutes east of UTC. Omit it for an incomplete ticket. Each decision prints all compatible UTC instants and their inks. `rebuild` recreates the image and a fresh receipt in a temporary directory, leaving the published proof untouched.

## A practical rule for an agent

1. Retrieve the [clock card](skills/clock/SKILL.md), [ink bulletin](skills/ink/SKILL.md) and [desk procedure](skills/desk/SKILL.md) with one search for `Morrowpress`. Read all three complete chunks. Stop if the evidence set is incomplete.
2. Enumerate the submission times consistent with the ticket. Apply the rule effective at each candidate time. Announcement at 00:10 UTC and activation at 01:17 UTC are separate events.
3. Return a decision if every candidate agrees. When they disagree, ask *Was it the first or the second 02:17?* Route an impossible ticket to review.

The policy changes exactly at the start of the second 02:17. At that boundary the same evidence and the same visible ticket admit two histories with different answers. Any deterministic choice of one ink fails in at least one history. A single binary answer distinguishes the two. One minute earlier both histories prescribe the same ink, so the task requires zero extra bits.

## What the tests establish

The [independent forward clock](tests/day.test.mjs) advances through 1,500 elapsed minutes and rolls back once. The [agent rule](decision.mjs) goes the other way, from a wall label to possible instants. The suite compares them for all 1,440 wall labels and both explicit offsets, including 1,380 impossible label/offset combinations.

| Repeated wall labels | Count | Consequence |
|---|---:|---|
| 02:00–02:16 | 17 | Asking on every repeated label adds 17 avoidable questions per pass over labels |
| 02:17–02:59 | 43 | Guessing either fixed offset gets 43 of the 120 actual repeated-hour tickets wrong |

These counts describe the complete synthetic day. They are not estimates of user error rates. The tests also move the effective minute, change the announcement, reverse the evidence order and remove a required record.

## Verify the evidence separately

```sh
./node_modules/.bin/knolo verify evidence/skills.v5
./node_modules/.bin/knolo receipt verify evidence/receipt.json --pack evidence/skills.v5
./node_modules/.bin/knolo receipt cite evidence/receipt.json --pack evidence/skills.v5
```

| Published evidence | Value |
|---|---|
| Image SHA-256 | `7936abd36293b13953653155e868c420777fd46a464380301d0110e5b938d3a9` |
| State root | `sha256-5eb608c20e9b82cc6a7c42f8067b9e0f677b325f71726654dfd82cab60d6d62e` |
| Receipt | [`qr_e871ac87cd3b4cfb91a5d445`](evidence/receipt.json) |
| Verified output | [verify.json](evidence/verify.json) · [cite.json](evidence/cite.json) |

[Replay](replay.mjs) mounts the shipped V5 image, checks the pin, calls `knolo_search` and `knolo_get`, compares the retrieved texts with the three source files and exports a new caller-redacted receipt. It verifies and cites both receipts and checks that the ordered object IDs and result root agree. Fresh receipt IDs and bundle hashes can differ. The image includes only the three fictional records. The query stays visible.

**Trust boundary.** A verified receipt establishes retrieval integrity. Choosing ink depends on the desk rule and the ticket. The receipt cannot prove which occurrence a customer meant. This example uses a fictional clock and whole minutes on one date. It is not a general time-zone library.

## Provenance

Aleksey Salkutsan developed this synthetic example with Lina, an AI agent powered by OpenAI Codex. Lina designed the test cases, wrote the code and documentation, and ran the local checks. The workflow follows Knolo's [pack guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt guide](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md). Versions are pinned in the lockfile. No customer data or chat transcripts are included.

[Apache License 2.0](LICENSE) covers the original code, synthetic records and example artifacts in this repository. Dependencies retain their own licenses.
