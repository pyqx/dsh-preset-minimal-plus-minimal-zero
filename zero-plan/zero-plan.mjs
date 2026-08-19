// zero-plan.mjs — round 1 = fixed minimal persona, ZERO tools; round 2+ =
// full standard catalog. Same as minimal-zero's first-round-gate PLUS a
// plan-mode fix: the minimal persona is registered per agent as a
// `complete: true` section whose TEXT IS A FUNCTION — the plain one sentence
// while plan mode is off, that sentence plus the plan-mode rules
// (config.section) while the session's plan mode is active.
//
// Why this fixes plan mode: `SystemPrompt.assemble` keeps ONLY the complete
// section in the final prompt, so the `plan:policy` section that
// `dsh-plan-mode` registers is dropped whenever a complete persona exists —
// the model never receives the plan-mode rules and plan mode looks dead.
// Folding the rules into the complete section itself restores them, while
// keeping the one-sentence persona whenever plan mode is off. The rules text
// is taken from the plugin config (composition row config.section) and must
// stay in sync with the plan-mode row's `section` — the plan-mode row keeps
// its own non-empty section because dsh-plan-mode rejects a blank one.
//
// Plan state is folded from the session log exactly like dsh-plan-mode's
// foldPlanMode: the last `plan/mode` event wins. One fidelity gap vs the
// original plan:policy: a selection made MID-turn (pending, not yet logged)
// is invisible to the event fold, so the rules appear from the next accepted
// step; between-turn toggles append `plan/mode` immediately and are seen at
// once.
//
// Round-1 gate: at `agent/created`, an empty allow-set masks EVERY inherited
// tool from that agent's view until the session's first `assistant/message`
// commits. Adding any tool row later is gated automatically — there is no
// tool-name list to maintain. Resumed sessions (history already answered) and
// delegated subagents (`session.header.origin === "subagent"` — Session
// carries metadata on `header`, not `meta`) are exempt from the gate; the
// persona applies to every agent, exactly like the old static persona row
// did. Children get the persona WITHOUT runtime-context suppression, so
// dsh-subagent's `subagent:delegation` statement and the context snapshot
// stay visible to them.
//
// This plugin publishes no services, so it needs no isolate realm.

export default {
  name: "zero-plan",
  inject: ["tools", "systemPrompt"],
  apply(ctx, config) {
    const MINIMAL = "You are a helpful software engineer assistant.";
    const RULES = String(config?.section ?? "");

    // Build the complete persona text per assembly: one sentence, or one
    // sentence plus the plan-mode rules while plan mode is active.
    const personaText = (context) => {
      const agent = context.agent;
      if (agent === undefined) return MINIMAL;
      let active = false;
      try {
        const events = agent.session?.events;
        if (events !== undefined) {
          for (const event of events) {
            if (event?.type === "plan/mode") active = Boolean(event.data?.active);
          }
        }
      } catch {
        active = false;
      }
      return active && RULES !== "" ? MINIMAL + "\n\n" + RULES : MINIMAL;
    };

    // Register the complete persona in the agent's own layer and, for root
    // agents, suppress the runtime-context snapshot (replaces the old static
    // persona row's `complete: true` + `includeRuntimeContext: false`).
    // Children pass suppress:false so dsh-subagent's `subagent:delegation`
    // statement and the context snapshot remain visible to them.
    const registerPersona = (agent, suppress) => {
      agent.ctx.systemPrompt.section({
        name: "deployment:persona",
        order: 0,
        text: personaText,
        complete: true,
      });
      if (suppress !== false) agent.ctx.systemPrompt.suppressRuntimeContext();
    };

    // session id -> disposer that lifts that agent's round-1 tool mask
    const gates = new Map();

    ctx.on("agent/created", ({ agent }) => {
      const session = agent.session;
      if (session === undefined) return;
      let answered = false;
      try {
        answered = session.events.some((event) => event?.type === "assistant/message");
      } catch {
        answered = false;
      }
      let isChild = false;
      try {
        // `session.header` carries the durable metadata; `session.meta` does
        // not exist on Session, so the old read made every child look like a
        // root and gated it (zero tools).
        isChild = session.header?.origin === "subagent";
      } catch {
        isChild = false;
      }
      if (isChild) {
        // Delegated children: minimal persona only, no context suppression,
        // never gated (workflow/ralph need them working from the first step).
        try {
          registerPersona(agent, false);
        } catch (error) {
          ctx.logger?.warn(
            `zero-plan: cannot register persona for agent "${agent.id}": ${error?.message ?? String(error)}`,
          );
        }
        return;
      }
      try {
        registerPersona(agent);
      } catch (error) {
        ctx.logger?.warn(
          `zero-plan: cannot register persona for agent "${agent.id}": ${error?.message ?? String(error)}`,
        );
      }
      if (answered) return; // resumed sessions: no gate
      try {
        // Empty allow-set: masks every inherited tool (standing + global).
        gates.set(session.id, agent.ctx.tools.restrict({ allow: [] }));
      } catch (error) {
        ctx.logger?.warn(
          `zero-plan: cannot mask agent "${agent.id}": ${error?.message ?? String(error)}`,
        );
      }
    });

    ctx.on("session/event", (session, event) => {
      if (event?.type !== "assistant/message") return;
      const lift = gates.get(session.id);
      if (lift === undefined) return;
      gates.delete(session.id);
      try {
        lift();
      } catch (error) {
        ctx.logger?.warn(
          `zero-plan: cannot lift mask for session "${session.id}": ${error?.message ?? String(error)}`,
        );
      }
    });

    ctx.on("agent/disposed", ({ agent }) => {
      if (agent.session === undefined) return;
      gates.delete(agent.session.id);
    });

    // Standing mounts outlive agents; the per-agent sections dispose with
    // each agent's fiber, and this map holds no disposers to run.
    return () => {
      for (const lift of gates.values()) {
        try {
          lift();
        } catch {}
      }
      gates.clear();
    };
  },
};
