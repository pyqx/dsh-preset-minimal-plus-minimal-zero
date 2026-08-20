---
name: learner-profile-research
description: Use ONLY for P0-08 learner-profile theory research that reads user-authorized SiYuan documents, binds selected theory blocks to a current I2 research topic, or records an authoritative no-relevant-source outcome through the project learner_profile tools.
compatibility: DSH/Cordis preset skill; requires the hermes_learner_profile.opencode_bridge Python module, a trusted controller-provided run scope, and local SiYuan configuration.
metadata:
  domain: learner-profile
  iteration: P0-08
---

# Learner Profile Theory Research

Use the project `learner_profile_*` tools only in the current DSH/Cordis session. The Python service, not the model, is authoritative for run scope, authorization, source identity, provenance, persistence, idempotency, audit, and deletion propagation. Never pass a run ID, user ID, nonce, database path, session ID, authorization status, or cleanup status as a tool argument; those come only from the trusted controller environment.

## Required Workflow

1. Call `learner_profile_list_i2_topics`, select only one returned topic, then call `learner_profile_read_selected_i2_topic_context` with its `topic_id`. Treat the returned revision, bounded student evidence summaries, judgments, latest stage check, and theory metadata as authoritative. If those facts are unavailable or truncated in a way that blocks the request, state the limitation; never invent them and never create or activate a topic.
2. Query SiYuan only when the current theory basis is insufficient for the topic or evidence gap.
3. Call `learner_profile_list_authorized_documents`. Treat only its returned notebook/document pairs as readable. Never infer authorization from a path, title, prior result, or user mention.
4. Search from broad structure to narrow content: document directory, chapter, subsection, narrowly phrased query, then a candidate block. Prefer heading or concept queries before searching for detailed prose. Search results may be truncated previews; read the chosen block before adopting it.
5. Keep every search within one authorized notebook/document pair. Use `within_block_id` after identifying a relevant chapter or subsection. Keep `limit` and context counts as small as practical.
6. Compare candidate theory blocks and autonomously select the most relevant block when the source is clearly ordinary, non-sensitive theory material inside the authorized document. The user does not need to approve each such block.
7. Stop before reading or importing when the operation would reach another notebook/document, a possibly private note, sensitive material, or a source whose nature or authorization is unclear. Ask the user to decide; do not probe the source first.
8. Import only a block actually adopted for the selected current I2 topic. Call `learner_profile_import_and_bind_topic` with identifiers, the exact `expected_topic_revision` returned by the selected-topic context, a concise theory topic, and the selection reason. Re-read the selected-topic context before import if its revision may have changed. Do not import every search result or preserve rejected candidates.
9. If you examined the authorized scope and no source is relevant, call `learner_profile_report_no_relevant_source` once with a bounded reason. Do not call it before completing the authorized search, and never call it after a successful import.
10. Before finishing, call `learner_profile_submit_research_proposal` exactly once with one controlled research output (interpretation or hypothesis), at least one structured evidence gap, and only evidence/I3 basis identifiers returned by the selected-topic context. Never fabricate identifiers, revisions, or gaps; the service fixes revisions itself.
11. Treat the import, no-source, or proposal result as authoritative. Never claim a binding succeeded when the tool returned an error or when the backend could not re-read and verify the block. Text alone is never a success outcome.

## Restored Authorization Refresh

Portable restore always downgrades document authorizations to
`refresh_required`, sources to `refresh_required`, snapshots to hash-only, and
links to `recheck_required`. Restored provenance is not online read
authorization: `learner_profile_list_authorized_documents` returns only
currently active documents and therefore omits restored documents until the
user completes the explicit document-bound reauthorization
(`reauthorize-siyuan-document:<document_id>:<expected_revision>`). The agent
must never attempt, claim, or fabricate reauthorization; no tool in this
session accepts a confirmation, user ID, authorization status, or revision for
reauthorization, and the backend rejects AI actors. If a search, read, or
import fails because a document is `refresh_required`, ask the user to
reauthorize the document and stop; do not probe the source first, and never
treat a prior authorization, path, title, or archive as current authority.

## Evidence Separation

Always present the result in four explicitly separate parts:

- **Textbook source**: what the selected source says, with its returned source identifiers. A quotation or preview remains theory material, not a student fact.
- **AI research inference**: the bounded interpretation or hypothesis derived from that source. Label uncertainty and scope.
- **Student evidence**: independently recorded learner evidence that supports, contradicts, or does not address the inference. Never manufacture support from the theory text.
- **Evidence gap**: observations or checks still required before changing a topic judgment, evaluating an intervention, or proposing a formal profile candidate.

Theory material alone cannot upgrade a topic judgment, prove that a plan works, or create a formal learner-profile candidate.

## Hard Boundaries

- Never expand authorization. A successful read of one block does not authorize its parent, siblings, linked documents, notebook, or database.
- Never access SiYuan through arbitrary HTTP, endpoint, API path, SQL, shell command, or a write API. Use only the eight learner_profile_* tools described below.
- Never ask for, pass as tool arguments, print, or persist a SiYuan token. Tokens belong only in environment variables or local secret configuration.
- Never send theory text to `LearningMaterialRequest`, ingestion, extractor/reviewer, `CandidateRecord`, `ResearchEvidenceRecord`, I3 measurements, formal profile storage, Mem0, or ordinary agent context.
- Never use ingestion as a shortcut for theory import. Theory sources and student evidence are different data classes.
- Never submit source body, hash, access time, source path, source status, endpoint, API path, SQL, credentials, run ID, user ID, nonce, or database path to the import tool. The Python service must re-read the block and derive provenance itself.
- Never start another another agent window or session, schedule background work, continue after this session closes, or claim that research will continue automatically.
- Never perform a whole-library scan, periodic refresh, topic scan, automatic topic creation/activation, SiYuan write, or theory-driven automatic profile change.
- Never claim `succeeded_no_relevant_source` from the final text; only the authoritative bridge recording counts.

## Available Tools

- `learner_profile_list_i2_topics`: list bounded selectable non-sensitive draft or active I2 topics and their current revisions.
- `learner_profile_read_selected_i2_topic_context`: read one bounded topic context under an atomic audited research-check lifecycle; it returns no check token, raw learner source, theory content, access path, user ID, or mutation secret.
- `learner_profile_list_authorized_documents`: list the exact document scope authorized for the configured user.
- `learner_profile_search_authorized_documents`: run a narrow query in one authorized document, optionally below a known chapter/subsection block.
- `learner_profile_read_candidate_block`: read one complete candidate block after its notebook/document identity is known.
- `learner_profile_import_and_bind_topic`: ask the Python service to verify the exact expected topic revision, re-read one selected block, import its immutable source snapshot, bind it to that draft or active non-sensitive unmerged I2 topic, and associate it with the active research run in the same transaction.
- `learner_profile_report_no_relevant_source`: ask the Python service to authoritatively record that the active run found no relevant authorized source; accepts only a bounded reason and optional bounded focus result.
- `learner_profile_submit_research_proposal`: ask the Python service to durably persist one controlled AI-authored interpretation/hypothesis with structured evidence gaps into the active confirmed run. The proposal binds the exact run, topic revision, selected topic evidence/I3 basis, and the run's imported theory refs; it never creates learner evidence, a supported judgment, a formal profile, or memory rows, and it never changes topic state.

On authorization, document/block mismatch, timeout, unavailable source, oversized response, or invalid response, fail closed. Do not retry by widening scope; narrow the request or ask the user for the relevant authorization decision.
