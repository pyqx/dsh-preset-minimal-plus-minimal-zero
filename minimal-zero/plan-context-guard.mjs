// plan-context-guard.mjs — minimal-zero-plan user-message plan injection.
//
// The complete persona swallows system-prompt sections, so the normal
// `plan:policy` section never reaches the model in this preset. This plugin
// re-injects the same plan-mode rules through DSH's runtime-context channel:
// `systemPrompt.context()` becomes a user-role message in the request, which
// is NOT filtered by `complete: true`.
//
// It lives inside the same `planMode` isolated realm as `dsh-plan-mode`, so it
// can read the authoritative plan state (including pending `/plan` selections)
// through `ctx.planMode.get(agent)` and reuse the exact configured rules text
// from `ctx.planMode.section`.
//
// It also filters the assembled runtime contexts to keep ONLY `plan:policy`,
// so enabling runtime context does not leak cwd/env/other context snapshots.

export default {
  name: "plan-context-guard",
  inject: ["systemPrompt", "planMode"],
  apply(ctx) {
    ctx.systemPrompt.context({
      name: "plan:policy",
      order: 50,
      text: (assemblyContext) => {
        const agent = assemblyContext?.agent;
        if (agent === undefined) return "";
        let state;
        try {
          state = ctx.planMode.get(agent);
        } catch {
          return "";
        }
        const active = state?.active === true;
        const pendingActive = state?.pending === true;
        return active || pendingActive ? ctx.planMode.section : "";
      },
    });

    // Keep ONLY the plan:policy runtime context. The complete persona still
    // keeps system-prompt sections to just the persona; this filter prevents
    // any other runtime context from leaking into the user-message channel.
    ctx.on("system-prompt/assemble", async (_assembly, context, next) => {
      const assembled = await next();
      if (assembled === undefined || !Array.isArray(assembled.contexts)) {
        return assembled;
      }
      return {
        ...assembled,
        contexts: assembled.contexts.filter((entry) => entry?.name === "plan:policy"),
      };
    });
  },
};