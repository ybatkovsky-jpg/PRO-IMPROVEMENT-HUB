# Delivery Protocol

## Intake

The owner may submit free-form text, voice transcription, screenshot, video, or file. Preserve the original input. Capture available context (product, page/module, timestamp, environment, app version) without inventing missing context.

AI may propose category, title, impact, priority, reproduction steps, and expected outcome. Mark inferred fields as unverified until confirmed or supported by evidence.

## Analysis

Distinguish observed fact, reporter interpretation, hypothesis, verified root cause, desired outcome, and proposed implementation.

Reproduce when tools/environment permit. If not reproducible, record exact conditions attempted and limitations. Ask only questions that materially affect scope or acceptance.

## Change request contract

Every request contains stable ID; immutable original feedback reference; product and profile version; category and priority rationale; problem/current behavior; desired outcome/value; in/out of scope; assumptions/open questions; impact/dependencies; observable acceptance criteria; risk/approvals; verification plan.

## Approval gates

Owner approval is required before implementation if behavior/scope is ambiguous; business policy, financial calculations, permissions, or data semantics change; destructive/irreversible impact exists; external costs/vendors/sensitive data flows are introduced; or production/protected-branch action is requested.

Low-risk implementation details may be delegated once outcome and acceptance criteria are clear.

## Implementation

- Work in a dedicated branch or isolated workspace.
- Read canonical product documentation and inspect actual implementation.
- Keep changes scoped; avoid unrelated refactors.
- Add/update appropriate tests.
- Preserve backward compatibility where required.
- Record exact commit SHA, changed files, migration effects, and limitations.
- Never claim unrun tests.
- Never weaken/delete tests solely to obtain a pass.

## Verification evidence

As applicable: test command and exit status; counts/skips; build/type/lint; migration and integrity results; API/UI/browser scenarios; screenshots/recordings; CI run/artifacts; commit/PR references.

Independent reviewer checks original feedback, approved requirement version, acceptance criteria, diff, and evidence—not merely the implementer's summary.

## Verdicts

- ACCEPTED: all mandatory criteria verified.
- ACCEPTED_WITH_CONDITIONS: only documented non-blocking conditions remain and owner approves.
- CHANGES_REQUIRED: mandatory criterion fails or lacks evidence.
- BLOCKED: dependency/environment prevents verification.
- NOT_VERIFIABLE: evidence insufficient; never present as passed.

## Owner acceptance and closure

Present concise change summary, before/after behavior, evidence, limitations, and inspection path. Technical completion and owner acceptance are separate.

On closure retain original feedback, approved requirement, decisions, implementation references, independent review, test evidence, owner verdict, and release reference. Record realized benefit when measurable.