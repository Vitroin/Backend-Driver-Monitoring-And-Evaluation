# AI workflow rules

How any coding agent must work in this repository.

## 1. Start every session the same way

1. Read [`progress-tracker.md`](progress-tracker.md): the resume point.
2. Read the feature's file in [`spec/`](spec/README.md), then [`architecture.md`](architecture.md)
   (invariants) and [`code-standards.md`](code-standards.md).
3. Read the matching rules in [`../README.md`](../README.md) §3 and any SRS row the spec cites.

## 2. Before writing code

- No spec for the feature? Write one from the template in [`spec/README.md`](spec/README.md) and get it
  approved first.
- **Resolve the spec's open questions with the user.** Never pick a value for a "TBC" silently.
- Copy the nearest existing module and name it in your report.
- Check the invariants. If the task needs one broken, stop and ask.
- Stay in scope: no drive-by refactors. List what you noticed instead.

## 3. Cite, don't recall

- **Libraries**: NestJS 12, Mongoose 9, Zod 4, BullMQ 6 and Fastify 5 are recent. Check the installed
  version's official docs or types before relying on an API, and link what you used.
- **Requirements**: cite the SRS ID or README section.
- **Code**: point to `path/file.ts:line`, and only for code opened in this session.
- The README can be out of date. When it disagrees with the code, the code is the truth: say so.

## 4. No "done" without evidence

A change is done only when its checks **ran in this session** and their output was read.

| Change | Required evidence |
|---|---|
| Any TypeScript | `npx tsc --noEmit --incremental false`: no errors |
| Any logic | `bun run test`: every test passes |
| Any code | `bun run lint`: no new warnings |
| Route added or changed | Called on a running server: success, wrong role, missing permission, out of scope, invalid body |
| Model or index | Existing data considered; seeds updated; `bun run seed:verify` passes |
| Env variable | In the Zod schema and `.env.example`; app starts |
| FastAPI call | Exercised against the real FastAPI service, not only a mock |
| PDF or email | Opened and looked at, in English **and** Arabic for the PDF |

The baseline is in [`progress-tracker.md`](progress-tracker.md#verified-baseline).

- **Banned in reports:** "should work", "this will fix it", or "done" and "tests pass" without the output.
- **A check that couldn't run** is reported plainly, with the reason.
- **Never make a check pass by weakening it**: no skipped tests, `any`, `@ts-ignore` or looser config.

## 5. Ask first

- Adding, removing or upgrading a dependency.
- Changing a route, a response shape or an enum value: Frontend or FastAPI must follow.
- Seeds or scripts against a database that isn't a local throwaway. `seed:fresh` deletes data.
- Editing `.env`, Docker files, or the SRS.
- `git commit`, `push` or branches.
- Sending real email or uploading to the real Cloudinary account.

## 6. Report format

1. **What changed**: files, one line each.
2. **Evidence**: commands and their results.
3. **Not verified**: and why.
4. **Follow-ups**: noticed but left alone.

## 7. End every session

- Update the status in the feature's spec, [`spec/README.md`](spec/README.md) and
  [`progress-tracker.md`](progress-tracker.md).
- Add a dated session note: what was done, the evidence, open questions, and the **next step**, written
  for an agent with no memory of this session.
- Update `../README.md` when an endpoint, model or business rule changed.
