// first-round-gate.mjs — v2: round 1 = fixed persona, ZERO tools.
//
// Unlike the minimal-plus v1 gate (a hardcoded deny list of five extra tool
// names), this gate uses `tools.restrict({ allow: [] })`: an empty allow-set
// admits NO inherited tool name, so every tool this preset's composition
// registers is masked from each agent's view until the session's first
// assistant message commits. The mask then lifts and every later model step
// sees the complete standard catalog. There is no tool-name list to keep in
// sync with the composition — adding any tool row later is gated
// automatically.
//
// How it works:
// - Tools are layered per scope: preset rows register into this preset's
//   standing scope layer, and each agent joins it as a parent scope.
// - `tools.restrict()` called through an agent's own ctx appends a mask to
//   that agent's layer (the same mechanism the subagent runtime uses for
//   per-child tool filters). The mask hides INHERITED tools for that agent
//   only — its own layer's registrations are exempt — and disposes with the
//   agent's fiber.
// - `agent/created` fires after the agent joined this standing mount and
//   before its first turn, so the mask is in place for round 1.
// - `assistant/message` is the committed first model response; lifting then
//   makes the next step (or the next turn) see the full catalog.
//
// Two exemptions:
// - Resumed sessions: history already containing `assistant/message` is left
//   alone — the gate is about the session's FIRST round.
// - Delegated subagents: `session.meta.origin === "subagent"` is the durable
//   marker. Spawn children start with an empty history, so the resume check
//   alone would gate them too; a gated child would answer its first round
//   with pure text, and workflow/ralph collectors would read that text as the
//   child's result. (Fork children additionally share an already-answered
//   history, so either path stays exempt.)
//
// This plugin publishes no services, so it needs no isolate realm.

export default {
  name: "first-round-gate",
  inject: ["tools"],
  apply(ctx) {
    // session id -> disposer that lifts that agent's mask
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
        isChild = session.meta?.origin === "subagent";
      } catch {
        isChild = false;
      }
      if (answered || isChild) return;
      try {
        // Empty allow-set: masks every inherited tool (standing + global).
        gates.set(session.id, agent.ctx.tools.restrict({ allow: [] }));
      } catch (error) {
        ctx.logger?.warn(`first-round-gate: cannot mask agent "${agent.id}": ${error?.message ?? String(error)}`);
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
        ctx.logger?.warn(`first-round-gate: cannot lift mask for session "${session.id}": ${error?.message ?? String(error)}`);
      }
    });

    ctx.on("agent/disposed", ({ agent }) => {
      if (agent.session === undefined) return;
      gates.delete(agent.session.id);
    });

    // Standing mounts outlive agents, but keep disposal reversible anyway.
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
