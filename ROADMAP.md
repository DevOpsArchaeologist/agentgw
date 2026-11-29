# agentgw roadmap

agentgw caps what one agent task can cost and do, across every model, tool
and agent it touches. This roadmap lists what we plan to build next, and why.
It comes from a review of competing gateways and of the problems teams report
when they run models and agents in production (November 2026). Sources are
listed at the end.

The roadmap is in three stages: **Now**, **Next** and **Later**. Order within
a stage is priority order. There are no dates; design partners shape the
order. To ask for a change, [open an early-access request](https://github.com/DevOpsArchaeologist/agentgw/issues/new?template=early-access.yml).

## Built today

Run budgets, loop detection, MCP tool pinning, per-agent tool filtering in
`tools/list`, quotas per agent and person, rate limits, guardrail checks
with a prompt-injection heuristic, human approval, replay of side-effecting
tools, agent and user identity, canary routing, retries with backoff,
fallback models, response cache, GPU-aware routing, long-session
summarizing, governed document AI, audit-only mode, OpenTelemetry export,
budget alerts, shared run state across replicas through Redis, PII
redaction for prompts to external models, stopping a run through the admin
API, and a signed Helm chart.
The [site](https://devopsarchaeologist.github.io/agentgw/) describes each one.

## Now: finish production readiness

A gateway in the network path has to be as reliable as the network. The
first four items reuse code that already exists, so they come first.

| Item | Why |
|---|---|
| **Rate limits shared across replicas** *(in review)*. Move the token buckets to the same Redis store that already holds run state and quotas. | Rate limits are per replica today, so three replicas allow three times the limit. This finishes the high-availability work. |
| **Chosen failure mode.** Per route, fail closed (refuse, as today) or fail open (pass and record) when the shared state store is unhealthy. Plus failover guidance for the Redis deployment. | Buyers ask this first. Safety-critical tools and low-risk chat need different answers. |
| **Published overhead** *(in review)*. Added latency at p50 and p99, measured under load, with the benchmark in the repository. | Competing gateways publish their numbers. Without ours, buyers assume the worst. |
| **Install without Kubernetes** *(in review)*. Document running the existing container on a VM or Docker host. | Some teams pilot agents before they have a cluster. The image already exists; only the guide is missing. |
| **More model APIs.** Anthropic, Amazon Bedrock, Google Gemini and Azure OpenAI with the same budgets. Their OpenAI-compatible endpoints are *in review*. Native adapters come next, starting with Anthropic Messages, because the compatibility layers leave out features such as Anthropic prompt caching. | The proxy speaks the OpenAI format only. This is the most common reason a team cannot adopt agentgw. |
| **Supply-chain proof.** A software bill of materials and signed build provenance for every image and chart, and pinned dependencies. | A popular open-source LLM gateway shipped malicious releases through PyPI in March 2026. A gateway holds every provider key, so this matters more than for most software. |

## Next: control the whole task

| Item | Why |
|---|---|
| **Rules across a task.** Policy over a sequence of calls. First rule: once a task reads a tool marked sensitive, refuse tools marked outbound for the rest of that task. | Per-call permissions cannot express this, so per-request gateways cannot offer it. agentgw already keeps each task's state in one place. |
| **Per-person credentials.** Tools act with the user's own permissions through OAuth token exchange (RFC 8693). Permissions can only shrink at each hand-off between agents. | Tool credentials come from configuration today. Large companies require user-level access, and cloud gateways already offer token exchange; narrowing at every hand-off is the part nobody enforces yet. |
| **Wider PII redaction.** Prompts to external models are redacted today. Extend it to tool arguments, tool results, logs and exported traces, and to more kinds of personal data. | Teams cannot send ledger data to their SIEM if it holds customer data. |
| **Tamper-evident ledger.** Hash-chained ledger entries, a retention setting and an export. | The EU AI Act asks high-risk systems to keep automatic logs for at least six months. Auditors want proof that logs were not edited. |
| **Run viewer.** Replay any task call by call, raise its budget or let it resume. Stopping a run already works through the admin API. | Teams report that finding the cause of an agent incident often takes more than a day. A halted task today can only be retried from the start. |
| **Team keys.** Gateway-issued keys for each team, each with its own limits, models and tools. | Platform teams want to hand out access without sharing provider keys. |

## Next: model deployment

agentgw already routes to self-hosted models. These items make it work with
the rest of a Kubernetes inference stack instead of beside it.

| Item | Why |
|---|---|
| **Dated price tables.** Keep each price change with its date, so past tasks keep the price they ran at. | Each model has one fixed price today. Provider prices change often, and recomputing old tasks at today's price breaks chargeback. |
| **Kubernetes inference routing.** Route to an `InferencePool` from the Gateway API Inference Extension, and leave cache- and load-aware pod choice to its endpoint picker or llm-d. Keep our own routing for clusters without them. | This is becoming the standard way to route to vLLM and NIM pods. Working with it is better than competing with it. |
| **True cost of self-hosted models.** Price self-hosted tokens from GPU cost and measured utilization, not a fixed rate. Optional OpenCost integration. | At 25% GPU utilization, a nominal $1 per million tokens really costs $4. Task budgets are only as good as their prices. |
| **LoRA adapter routing.** Treat an adapter as a model in policy, budgets and the ledger, and route to pods that have it loaded. | Teams serve many fine-tuned adapters on one base model. Each needs its own access rules and costs. |
| **Shadow traffic and automatic rollback.** Copy a share of tasks to a new model without returning its answers, and stop a canary when its error rate, cost per task or latency crosses a limit. | Canary routing is built. Teams also want to compare a new model safely and roll back without a person watching. |
| **Autoscaling signals.** Export queue depth and tokens in flight per model as metrics that KEDA or the Horizontal Pod Autoscaler can use. | GPU pods should scale on queue depth, not CPU. agentgw sees the queue before the model server does. |

## Later

| Item | Why |
|---|---|
| **Tool search.** Each agent already sees only the tools it may use. Next, an optional search tool that returns matching definitions instead of the whole list. | Large tool catalogues use tens of thousands of tokens per request, even after filtering. |
| **Model-based injection detector.** A model check on prompts and tool results, beside today's patterns and built-in heuristic. | Patterns and heuristics miss rephrased attacks, especially inside tool results. |
| **Similar-request cache.** Answer requests that mean the same thing from the cache, off by default, with a similarity limit per route. | The exact-match cache misses most repeats in natural language. It is later because a near match can be the wrong answer, which matters more for agents than for chat. |

## Not planned

These are real problems, but they belong in other tools, or they work
against running in the customer's own cluster.

- **Agent memory** and **durable execution** belong in the agent framework or a workflow engine.
- **Quality evaluation** belongs in an evaluation tool. agentgw sends it the traces through OpenTelemetry.
- **Training and fine-tuning** are outside the request path.
- **A hosted version.** agentgw runs beside your models, in your cluster, so prompts and keys never leave it.

## Sources

Many sources are vendor blogs. Figures are directional.

- Gateway comparisons: [Arcade](https://www.arcade.dev/blog/best-ai-gateways/), [Tetrate](https://tetrate.io/learn/ai/best-enterprise-ai-gateway), [agent gateway comparison](https://www.mintive.com/docs/compare/agent-gateway-comparison), [MCP gateway comparison](https://vdf.ai/blog/mcp-gateway-comparison/)
- Supply-chain risk: [Trend Micro on the LiteLLM compromise](https://www.trendmicro.com/en_gb/research/26/c/inside-litellm-supply-chain-compromise.html), [LiteLLM security update](https://docs.litellm.ai/blog/security-update-march-2026)
- Production problems: [Red Hat](https://www.redhat.com/en/blog/why-your-ai-agent-framework-isnt-enough-7-platform-capabilities-missing-production), [Cycles](https://runcycles.io/blog/ai-agent-production-gap-what-developers-are-saying), [state of AI observability 2026](https://github.com/vkorost/state-of-ai-observability-2026/blob/main/reports/Claude%20-%20Runaway%20agent%20cost%20loop%20incidents.md)
- Agent identity: [Strata on token exchange](https://www.strata.io/blog/agentic-identity/why-agentic-ai-demands-more-from-oauth-6a/), [Bounded Agents](https://arxiv.org/pdf/2608.15888)
- Audit: [EU AI Act Article 12 logging](https://dev.to/traceseal/eu-ai-act-article-12-logging-requirements-what-ai-agents-must-record-and-what-it-leaves-out-32k3), [high-risk timeline](https://agenticrail.nz/blog/eu-ai-act-agentic-ai-august-2026/)
- Model deployment: [Gateway API Inference Extension](https://github.com/kubernetes-sigs/gateway-api-inference-extension), [llm-d on Kubernetes](https://www.spheron.network/blog/llm-d-kubernetes-disaggregated-inference-guide/), [OpenCost on llm-d cost](https://opencost.io/blog/opencost-llmd-inference-cost/), [TrueFoundry on cost attribution](https://www.truefoundry.com/blog/llm-cost-attribution-team-budgets)
- Redaction and caching: [Bifrost guardrails](https://dev.to/kuldeep_paul/how-to-implement-llm-guardrails-at-the-gateway-layer-with-bifrost-3i0n)
