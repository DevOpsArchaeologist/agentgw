# agentgw website

Source for https://devopsarchaeologist.github.io/agentgw/, the public site
for agentgw, a gateway that caps what one AI agent task can cost and do
across every model, tool and agent it touches.

![agentgw demo: one request through five agents and OpenAI and NVIDIA NIM models, then a loop, a budget and a poisoned MCP tool stopped](media/demo.gif)

The demo above runs a real agentgw build against stand-in model and tool
servers. [Watch it as video](media/demo.mp4).

The site is a static page served by GitHub Pages. Its landing page is
`index.html`, with presentation in `styles.css` and browser interactions in
`script.js`. The simulator rules and ledger generation live in `sim.js`.
The agentgw source code is in a separate repository and is in private preview.

To ask for early access, [open an early-access request](https://github.com/DevOpsArchaeologist/agentgw/issues/new?template=early-access.yml).

See the [roadmap](ROADMAP.md) for what comes next.

The "Try it" simulator covers eight failure scenarios and a clean run, with
enforce, audit-only and off modes, shareable settings, a JSONL ledger and a
monthly runaway-cost estimate. It is simulated in the browser, not a hosted
model endpoint. Its decisions, error messages and ledger fields follow the
agentgw source. Run its tests with `node --test tests/*.test.js`.
