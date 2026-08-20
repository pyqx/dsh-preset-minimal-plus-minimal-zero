// learner-profile-kb/index.js — DSH Host bridge that exposes the
// learner-profile SiYuan knowledge-base research tools from the sealed
// hermes-learner-profile backend.
//
// This is the Cordis/DSH equivalent of the OpenCode project tool plugin
// D:\projects\learner-profile\.opencode\tools\learner_profile.ts. It spawns
// `python -m hermes_learner_profile.opencode_bridge` and forwards the same
// JSON request/response contract. The backend remains authoritative for
// authorization, source identity, provenance, persistence, idempotency, audit,
// and deletion propagation.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_DIR =
  process.env.LP_SOURCE_DIR ||
  "D:\\projects\\learner-profile\\p3-01-to-p3-09-documentation-replayable-e2e-closure";
const PYTHON =
  process.env.LP_PYTHON ||
  process.env.HERMES_LEARNER_PROFILE_PYTHON ||
  path.join(SOURCE_DIR, ".venv", "Scripts", "python.exe");
const BRIDGE_TIMEOUT_MS = 30000;
const MAX_OUTPUT_BYTES = 1000000;

const RUNTIME_ENVIRONMENT = new Set([
  "COMSPEC",
  "HOME",
  "HOMEDRIVE",
  "HOMEPATH",
  "LOCALAPPDATA",
  "PATH",
  "PATHEXT",
  "SYSTEMDRIVE",
  "SYSTEMROOT",
  "TEMP",
  "TMP",
  "USERPROFILE",
  "WINDIR",
]);

const LEARNER_PROFILE_ENVIRONMENT = new Set([
  "HERMES_LEARNER_PROFILE_CONFIG",
  "HERMES_LEARNER_PROFILE_DATABASE",
  "HERMES_LEARNER_PROFILE_USER_ID",
  "HERMES_LEARNER_PROFILE_TOPIC_ID",
  "HERMES_LEARNER_PROFILE_TOPIC_REVISION",
  "HERMES_LEARNER_PROFILE_RUN_ID",
  "HERMES_LEARNER_PROFILE_RUN_NONCE",
  "HERMES_LEARNER_PROFILE_PYTHON",
  "HERMES_LEARNER_PROFILE_PYTHONPATH",
]);

function buildEnvironment() {
  const env = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    const upper = name.toUpperCase();
    if (
      RUNTIME_ENVIRONMENT.has(upper) ||
      LEARNER_PROFILE_ENVIRONMENT.has(name) ||
      name.startsWith("HERMES_LEARNER_PROFILE_SIYUAN_") ||
      name.startsWith("SIYUAN_")
    ) {
      env[name] = value;
    }
  }
  const srcPythonPath = path.join(SOURCE_DIR, "src");
  env.PYTHONPATH = env.PYTHONPATH
    ? srcPythonPath + path.delimiter + env.PYTHONPATH
    : srcPythonPath;
  env.PYTHONIOENCODING = "utf-8";
  env.PYTHONUTF8 = "1";
  return env;
}

function runBridge(operation, args) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(PYTHON, ["-m", "hermes_learner_profile.opencode_bridge"], {
        cwd: SOURCE_DIR,
        env: buildEnvironment(),
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (error) {
      resolve({ ok: false, error: { code: "bridge_unavailable", message: error.message } });
      return;
    }

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { child.kill(); } catch {}
      resolve({
        ok: false,
        error: { code: "bridge_timeout", message: `learner-profile bridge timed out after ${BRIDGE_TIMEOUT_MS}ms` },
        stderr,
      });
    }, BRIDGE_TIMEOUT_MS);

    child.stdout.on("data", (d) => {
      if (settled) return;
      stdout += d.toString();
      if (stdout.length > MAX_OUTPUT_BYTES) {
        settled = true;
        clearTimeout(timer);
        try { child.kill(); } catch {}
        resolve({
          ok: false,
          error: { code: "bridge_output_too_large", message: "learner-profile bridge output exceeded 1MB" },
          stderr,
        });
      }
    });

    child.stderr.on("data", (d) => {
      if (!settled) stderr += d.toString();
    });

    child.on("error", (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: false,
        error: { code: "bridge_spawn_failed", message: error.message },
        stderr,
      });
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        resolve({
          ok: false,
          error: {
            code: "bridge_failed",
            message: "learner-profile Python bridge rejected or failed the request",
            exit_code: code,
          },
          stderr,
        });
        return;
      }
      try {
        resolve({ ok: true, value: JSON.parse(stdout) });
      } catch (error) {
        resolve({
          ok: false,
          error: { code: "invalid_bridge_response", message: `invalid JSON from bridge: ${error.message}` },
          stderr,
          stdout,
        });
      }
    });

    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify({ operation, arguments: args }));
  });
}

function invocationFor(args) {
  return createHash("sha256").update(JSON.stringify(args)).digest("hex");
}

function paramSchema(properties = {}, required = []) {
  const schema = {
    type: "object",
    properties,
    additionalProperties: false,
  };
  if (required.length > 0) schema.required = required;
  return schema;
}

function toolOutputSchema(description) {
  return {
    type: "object",
    description,
    properties: {},
    additionalProperties: true,
  };
}

function textRender(_args, value) {
  return [{ type: "text", text: JSON.stringify(value, null, 2) }];
}

function register(disposers, ctx, tool) {
  disposers.push(ctx.tools.register(tool));
}

function bridgeTool({
  name,
  description,
  operation,
  properties = {},
  required = [],
  buildArgs = (args) => args,
  concurrencySafe = true,
  timeoutMs = BRIDGE_TIMEOUT_MS,
}) {
  return {
    name,
    description,
    parameters: paramSchema(properties, required),
    output: {
      schema: toolOutputSchema(`${name} result`),
      render: textRender,
    },
    isConcurrencySafe: () => concurrencySafe,
    timeoutMs,
    async execute(args) {
      const result = await runBridge(operation, buildArgs(args || {}));
      return result.ok ? result.value : { ok: false, error: result.error, stderr: result.stderr };
    },
  };
}

const sourceId = {
  type: "string",
  minLength: 1,
  maxLength: 100,
  pattern: "^[A-Za-z0-9_-]+$",
};

const topicId = {
  type: "string",
  maxLength: 100,
  pattern: "^research_topic_[A-Za-z0-9_-]+$",
};

const evidenceGap = {
  type: "object",
  properties: {
    gap_kind: {
      type: "string",
      enum: [
        "missing_observation",
        "missing_source",
        "needs_recheck",
        "needs_measurement",
        "needs_comparison",
        "needs_confirmation",
        "other",
      ],
      description: "Structured evidence-gap kind; free text alone is not a gap.",
    },
    description: { type: "string", minLength: 1, maxLength: 1000, description: "Bounded gap description." },
  },
  required: ["gap_kind", "description"],
  additionalProperties: false,
};

const proposalBasis = {
  type: "object",
  properties: {
    entity_type: {
      type: "string",
      enum: ["measurement_observation", "trend_record", "transfer_record"],
      description: "Typed I3 basis kind returned by the topic context.",
    },
    entity_id: { type: "string", minLength: 1, maxLength: 200, description: "I3 basis record ID returned by the topic context." },
  },
  required: ["entity_type", "entity_id"],
  additionalProperties: false,
};

export default {
  name: "learner-profile-kb",
  inject: ["tools"],
  apply(ctx) {
    const disposers = [];

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_list_i2_topics",
      description:
        "List bounded selectable non-sensitive draft or active I2 topics for the configured learner. Returns no user ID, check token, confirmation, or mutation capability.",
      operation: "list_i2_topics",
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_read_selected_i2_topic_context",
      description:
        "Read one bounded non-sensitive current I2 topic context for theory research. Returns summarized learner evidence, joined judgments, the latest stage-check gaps, and theory metadata only; never raw evidence or theory snapshot content.",
      operation: "read_selected_i2_topic_context",
      properties: {
        topic_id: { ...topicId, description: "Topic ID returned by the bounded I2 topic list tool." },
      },
      required: ["topic_id"],
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_list_authorized_documents",
      description:
        "List only the currently active, online-readable SiYuan theory documents explicitly authorized for the configured learner-profile user. Restored/refresh-required documents are never listed until the user reauthorizes them; the agent cannot perform reauthorization. Accepts no endpoint, path, SQL, document content, hash, or status input and returns JSON.",
      operation: "list_authorized_documents",
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_search_authorized_documents",
      description:
        "Run a narrow search inside one explicitly authorized SiYuan notebook/document pair. Use a known chapter or subsection block to narrow scope when possible. Returns ephemeral candidate data as JSON.",
      operation: "search_authorized_documents",
      properties: {
        notebook_id: { ...sourceId, description: "Authorized SiYuan notebook ID returned by the list tool." },
        document_id: { ...sourceId, description: "Authorized SiYuan document ID returned by the list tool." },
        query: { type: "string", minLength: 1, maxLength: 300, description: "Narrow theory heading, concept, or phrase to find; not SQL or an API path." },
        within_block_id: { ...sourceId, description: "Known authorized chapter or subsection block ID used to narrow the search." },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 8, description: "Maximum candidate count; keep this small." },
      },
      required: ["notebook_id", "document_id", "query"],
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_read_candidate_block",
      description:
        "Read one complete candidate SiYuan theory block from its known authorized notebook/document. Imported-document sibling order is not trusted as context. Accepts identifiers and bounded context counts for protocol compatibility and returns JSON.",
      operation: "read_candidate_block",
      properties: {
        notebook_id: { ...sourceId, description: "Authorized SiYuan notebook ID returned by the list tool." },
        document_id: { ...sourceId, description: "Authorized SiYuan document ID returned by the list tool." },
        block_id: { ...sourceId, description: "Candidate block ID returned by the authorized search tool." },
        context_before: { type: "integer", minimum: 0, maximum: 5, default: 1, description: "Maximum preceding sibling blocks needed for interpretation." },
        context_after: { type: "integer", minimum: 0, maximum: 5, default: 1, description: "Maximum following sibling blocks needed for interpretation." },
      },
      required: ["notebook_id", "document_id", "block_id"],
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_import_and_bind_topic",
      description:
        "Import one selected authorized SiYuan theory block after server-side re-read and bind its immutable snapshot to an existing current I2 topic and to the active research run. Never accepts source body, hash, path, access time, status, endpoint, API path, SQL, credentials, run ID, user ID, or nonce. Returns JSON.",
      operation: "import_and_bind_topic",
      properties: {
        topic_id: { ...topicId, description: "Existing current I2 research topic ID; this tool never creates or activates topics." },
        expected_topic_revision: { type: "integer", minimum: 1, description: "Exact topic revision returned by the selected-topic context read." },
        notebook_id: { ...sourceId, description: "Authorized SiYuan notebook ID returned by the list tool." },
        document_id: { ...sourceId, description: "Authorized SiYuan document ID returned by the list tool." },
        block_id: { ...sourceId, description: "Selected block ID previously read through the candidate tool." },
        theory_topic: { type: "string", minLength: 1, maxLength: 200, description: "Concise theory concept represented by the selected block." },
        selection_reason: { type: "string", minLength: 1, maxLength: 1000, description: "Why this source is relevant to the current I2 topic and its evidence gap." },
      },
      required: ["topic_id", "expected_topic_revision", "notebook_id", "document_id", "block_id", "theory_topic", "selection_reason"],
      concurrencySafe: false,
      buildArgs: (args) => ({ ...args, invocation: invocationFor(args) }),
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_report_no_relevant_source",
      description:
        "Authoritatively record that the current research run found no relevant authorized source for its confirmed topic. Accepts only a bounded reason and optional bounded focus result; never run ID, user ID, topic owner, database path, SQL, status, or credentials. Returns JSON.",
      operation: "report_no_relevant_source",
      properties: {
        reason: { type: "string", minLength: 1, maxLength: 500, description: "Bounded reason why no authorized source is relevant to the current topic." },
        focus_result: { type: "string", minLength: 1, maxLength: 2000, description: "Optional bounded summary of what the search examined." },
      },
      required: ["reason"],
      concurrencySafe: false,
    }));

    register(disposers, ctx, bridgeTool({
      name: "learner_profile_submit_research_proposal",
      description:
        "Persist one controlled AI-authored research proposal (interpretation or hypothesis) with structured evidence gaps into the active confirmed research run. Binds the exact run, topic revision, selected topic evidence and I3 basis identifiers, and the run's imported theory links/sources/snapshots; never accepts run ID, user ID, nonce, revision, hash, database path, SQL, or credentials. Returns JSON.",
      operation: "submit_research_proposal",
      properties: {
        proposal_type: { type: "string", enum: ["interpretation", "hypothesis"], description: "Controlled research output kind; must be labeled explicitly." },
        content: { type: "string", minLength: 1, maxLength: 4000, description: "Bounded interpretation or hypothesis text derived from the reviewed topic context." },
        evidence_gaps: { type: "array", items: evidenceGap, minItems: 1, maxItems: 10, description: "Structured evidence gaps still required before a judgment or profile change." },
        evidence_ids: { type: "array", items: { type: "string", minLength: 1, maxLength: 200, pattern: "^research_evidence_[A-Za-z0-9_-]+$" }, maxItems: 50, description: "Topic evidence IDs returned by the selected-topic context; never fabricated." },
        i3_basis: { type: "array", items: proposalBasis, maxItems: 30, description: "Typed I3 basis IDs returned by the selected-topic context; never fabricated." },
      },
      required: ["proposal_type", "content", "evidence_gaps"],
      concurrencySafe: false,
      buildArgs: (args) => ({ ...args, invocation: invocationFor(args) }),
    }));

    return () => {
      for (const dispose of disposers) {
        try { dispose(); } catch {}
      }
    };
  },
};