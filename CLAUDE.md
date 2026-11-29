# Working on the agentgw website with Claude Code

- This repository is the public website, served by GitHub Pages from
  `main`: `index.html`, the "Try it" simulator in `sim.js` (tests:
  `node --test tests/*.test.js`), and `ROADMAP.md`. Pushing to `main`
  publishes the site.
- The gateway source is in a separate private repository; its
  `CLAUDE.md` has the full working context. Read it before changing
  anything here.
- Everything the site says, including the simulator's decisions and
  messages, must match the gateway's real behavior. Check the source
  before changing feature, roadmap or simulator text.
- Never add AI attribution lines to commits or pull requests (see
  `.claude/skills/karpathy-guidelines/SKILL.md`).
- Never put funding figures, traction or investor logos on the site that
  the maintainer has not provided.
