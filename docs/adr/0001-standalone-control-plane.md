# ADR-0001: Standalone product improvement control plane

- **Status:** PROPOSED
- **Date:** 2026-12-31

## Context

The platform coordinates improvements across multiple independent products, repositories, technology stacks, and agent environments. Embedding it in one product couples the workflow to that product's lifecycle and access model.

## Decision

Build PRO Improvement Hub as a standalone platform. Connect products through versioned product profiles and explicit integration adapters. Keep universal workflow and audit model in the Hub; keep product-specific business logic and quality rules in each profile.

## Consequences

### Positive
- One workflow can serve multiple products.
- Product-specific constraints remain isolated.
- The Hub evolves independently.
- Portfolio-level reporting becomes possible.

### Trade-offs
- Another application to operate and secure.
- Integrations and identity mapping require deliberate design.
- Cross-system operations need idempotency, audit trails, and explicit permissions.

## Revisit when

Evidence shows standalone deployment creates unacceptable operational overhead or a product requires a materially different governance model.