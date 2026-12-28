# 10 Insurance extras

**Status:** Not started · **Priority:** P3 · **Requirements:** FR-WEB-12, FR-WEB-14

## Goal

Complete the insurance workflow after the first policy.

## Today

The flow from registration to a one-year policy and claims works (`modules/insurance/`).

## Scope

- [ ] Notify the client about offers and decisions, and the insurer about answers (needs [03](03-notifications.md))
- [ ] Cancel a policy
- [ ] Renew a policy
- [ ] Remove uploaded files never attached to a claim
- [ ] An AI suggestion that helps the insurer decide

## Rules

- **The system never sets a price.** A suggestion explains facts and is labelled as a suggestion.
- Claims never change a driving score.
- Every step keeps who did it and when.

## Open questions

- Does the AI suggestion fit the rule that the report holds facts only? The Frontend's rules say Sahi
  never sets or suggests a price.
- Does a renewal need new trips?
- What happens to an open claim when a policy is cancelled?

## Done when

- Each transition has tests, including the ones that must be refused, and README §3.9 is updated.
