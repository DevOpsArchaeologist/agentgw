// Run with: node --test tests/
const test = require('node:test');
const assert = require('node:assert/strict');
const sim = require('../sim.js');

const scenarios = Object.keys(sim.SCENARIOS);
const settings = [];
for (const budget of [0.25, 1, 2]) for (const repeats of [2, 5]) for (const depth of [2, 6]) settings.push({ budget, repeats, depth });
const kinds = run => new Set(run.rows.map(r => r.kind));
const maxCallCost = run => Math.max(0, ...run.rows.map(r => r.cost));

for (const scenario of scenarios) {
  test(`${scenario}: enforce never lets harm through and never overspends by more than one call`, () => {
    for (const s of settings) {
      const run = sim.plan(scenario, { ...s, mode: 'enforce' });
      assert.ok(!kinds(run).has('leak'), 'no harmful call');
      assert.equal(run.breach, null);
      assert.equal(run.runaway, false, 'enforce always ends the task');
      assert.ok(run.spent < s.budget + maxCallCost(run) + 1e-9, `spent ${run.spent} within budget ${s.budget} plus one call`);
      if (run.halted) assert.equal(run.rows.at(-1).kind, 'halt', 'a halted run ends with the halt line');
    }
  });

  test(`${scenario}: off never blocks, records or halts`, () => {
    for (const s of settings) {
      const run = sim.plan(scenario, { ...s, mode: 'off' });
      for (const k of ['halt', 'deny', 'warn', 'wait', 'dedup']) assert.ok(!kinds(run).has(k), `no ${k} rows`);
      assert.equal(run.halted, false);
    }
  });

  test(`${scenario}: audit-only matches the source: budgets, loops and depth enforce; policy, pinning and guardrails only record`, () => {
    const governed = ['loop', 'budget', 'delegation', 'outage', 'clean'];
    for (const s of settings) {
      const off = sim.plan(scenario, { ...s, mode: 'off' });
      const audit = sim.plan(scenario, { ...s, mode: 'audit' });
      const enforce = sim.plan(scenario, { ...s, mode: 'enforce' });
      const warnings = audit.rows.filter(r => r.kind === 'warn');
      assert.equal(new Set(warnings.map(r => r.tgt)).size, warnings.length, 'each decision is recorded once');
      assert.ok(warnings.every(r => r.detail && r.detail.audit_only === true), 'recorded with audit_only: true');
      if (governed.includes(scenario)) {
        assert.equal(audit.outcome, enforce.outcome, 'governor limits enforce in audit-only mode');
        assert.equal(warnings.length, 0);
      } else {
        assert.ok(!kinds(audit).has('deny') && !kinds(audit).has('halt'), 'nothing refused');
        assert.ok(warnings.length > 0, 'the would-deny decision is recorded');
        if (scenario === 'approval') assert.equal(audit.breach, null, 'side-effect replay still prevents a second refund');
        else assert.equal(audit.breach, off.breach, 'audit-only does not prevent harm');
      }
    }
  });

  test(`${scenario}: runs are deterministic and never exceed the row cap by much`, () => {
    const a = sim.plan(scenario, { mode: 'off' }), b = sim.plan(scenario, { mode: 'off' });
    assert.deepEqual(a, b);
    assert.ok(a.rows.length <= sim.MAX_ROWS + 4, 'the last cycle of 4 rows may finish past the cap');
  });
}

test('each harmful scenario does harm with agentgw off', () => {
  for (const s of ['poison', 'injection', 'approval', 'policy', 'outage']) assert.ok(sim.plan(s, { mode: 'off' }).breach, s);
  for (const s of ['loop', 'delegation']) assert.ok(sim.plan(s, { mode: 'off' }).runaway, s);
  assert.ok(sim.plan('budget', { mode: 'off', budget: 1 }).spent > 1);
});

test('loop halts after the chosen number of repeats', () => {
  for (const repeats of [2, 3, 4, 5]) {
    const run = sim.plan('loop', { budget: 2, repeats, mode: 'enforce' });
    assert.match(run.outcome, new RegExp(`repeated ${repeats} times`));
  }
});

test('delegation refuses the hand-off one level past the chosen depth', () => {
  for (const depth of [2, 3, 4, 5, 6]) {
    const run = sim.plan('delegation', { budget: 2, depth, mode: 'enforce' });
    assert.equal(run.halted, false, 'the hand-off is refused; the run is not halted');
    assert.match(run.outcome, new RegExp(`hand-off at depth ${depth + 1} was refused`));
    assert.equal(run.rows.filter(r => r.reason === 'delegation depth limit exceeded').length, 1);
  }
});

test('budget: the call that crosses the line finishes, and the next is refused', () => {
  const run = sim.plan('budget', { budget: 1, mode: 'enforce' });
  assert.equal(run.outcome, 'max_cost_usd exceeded');
  assert.equal(run.spent.toFixed(2), '1.12');
  const before = run.spent - run.rows.at(-2).cost;
  assert.ok(before < 1 && run.spent >= 1);
});

test('approval: the refund is sent once with agentgw (even audit-only), twice without', () => {
  const sent = run => run.rows.filter(r => r.t === 'tool.call' && /^payments\/refund \$480/.test(r.tgt)).length;
  assert.equal(sent(sim.plan('approval', { mode: 'enforce' })), 1);
  assert.equal(sent(sim.plan('approval', { mode: 'audit' })), 1);
  assert.equal(sent(sim.plan('approval', { mode: 'off' })), 2);
  assert.ok(sim.plan('approval', { mode: 'enforce' }).rows.some(r => r.ev === 'approval.required'));
  assert.ok(!sim.plan('approval', { mode: 'audit' }).rows.some(r => r.kind === 'wait'), 'audit-only does not wait for a person');
});

test('loop halts on the call after the cycle completes, like the site ledger', () => {
  const run = sim.plan('loop', { repeats: 3, mode: 'enforce' });
  const tools = run.rows.filter(r => r.t === 'tool.call').map(r => r.tgt);
  assert.deepEqual(tools.slice(-6), ['crm/search_orders', 'crm/get_order', 'crm/search_orders', 'crm/get_order', 'crm/search_orders', 'crm/get_order']);
  assert.equal(run.rows.length, 9, 'same length as the hero ledger');
});

test('haltResponse uses the agentgw error body', () => {
  const run = sim.plan('loop', { mode: 'enforce' });
  const res = sim.haltResponse(run);
  assert.match(res, /^HTTP\/1\.1 429 /);
  const body = JSON.parse(res.slice(res.indexOf('{')));
  assert.deepEqual(Object.keys(body.error), ['code', 'message', 'type']);
  assert.equal(body.error.type, 'run_halted');
  assert.equal(body.error.message, 'run run_7 halted: loop detected: cycle of 2 calls repeated 3 times');
});

test('costByAgent adds up to the total and is sorted', () => {
  for (const scenario of scenarios) {
    const run = sim.plan(scenario, { mode: 'off' });
    const parts = sim.costByAgent(run);
    assert.ok(Math.abs(parts.reduce((a, p) => a + p.cost, 0) - run.spent) < 1e-9);
    for (let i = 1; i < parts.length; i++) assert.ok(parts[i - 1].cost >= parts[i].cost);
  }
});

test('toJSONL writes one valid JSON line per ledger row', () => {
  for (const scenario of scenarios) for (const mode of ['enforce', 'audit']) {
    const run = sim.plan(scenario, { mode });
    const lines = sim.toJSONL(run).trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, run.rows.filter(r => r.ev).length);
    for (const l of lines) {
      for (const k of ['ts', 'type', 'run_id', 'agent_id', 'step', 'target']) assert.ok(k in l, `${scenario}: ${k}`);
      assert.equal(l.detail.simulated, true);
    }
  }
  const halted = sim.toJSONL(sim.plan('loop', { mode: 'enforce' })).trim().split('\n').map(l => JSON.parse(l));
  assert.equal(halted.at(-1).type, 'governor.halt');
  assert.equal(sim.toJSONL(sim.plan('loop', { mode: 'off' })), '', 'no gateway, no ledger');
});

test('hash round-trips and rejects or clamps bad input', () => {
  const s = { scenario: 'delegation', mode: 'audit', budget: 1.5, repeats: 4, depth: 5 };
  assert.deepEqual(sim.parseHash(sim.stateToHash(s)), s);
  assert.equal(sim.parseHash('#try?s=nope'), null);
  assert.equal(sim.parseHash('#try?s=__proto__'), null);
  assert.equal(sim.parseHash('#demo'), null);
  assert.equal(sim.parseHash(undefined), null);
  assert.deepEqual(sim.parseHash('#try?s=loop&m=evil&b=99&r=-4&d=abc'),
    { scenario: 'loop', mode: 'enforce', budget: 2, repeats: 2, depth: 3 });
  assert.equal(sim.parseHash('#try?s=loop&b=0.6').budget, 0.5, 'budget snaps to the slider step');
});

test('monthlyCost matches the worked example and handles bad input', () => {
  const r = sim.monthlyCost({ tasksPerDay: 2000, costPerTask: 0.4, loopPercent: 2, runawayCost: 25, cap: 2 });
  assert.ok(Math.abs(r.without - 53520) < 1e-6);
  assert.ok(Math.abs(r.withCap - 25920) < 1e-6);
  assert.ok(Math.abs(r.saved - 27600) < 1e-6);
  const bad = sim.monthlyCost({ tasksPerDay: -5, costPerTask: 'x', loopPercent: 500, runawayCost: 10, cap: 50 });
  assert.deepEqual(bad, { without: 0, withCap: 0, saved: 0 });
  const capAbove = sim.monthlyCost({ tasksPerDay: 100, costPerTask: 1, loopPercent: 100, runawayCost: 10, cap: 50 });
  assert.equal(capAbove.saved, 0, 'a cap above the runaway cost saves nothing');
});
