# AI Assistance Disclosure

FestiQ was developed for AWS × WeMakeDevs Winter Hacks with assistance from AI coding tools.

## Areas with AI Assistance

- **Project planning & architecture review:** Identifying gaps against Winter Hacks criteria, reviewing trade-offs between single-item DynamoDB optimistic locking and multi-item transactional designs, and organizing phased upgrades.
- **UI design & starter assets:** Initial winter carnival mockups and artwork assets from the starter package, plus CSS layout refinement for WarmWindow, winter impact metrics, and responsive behavior.
- **Code generation & refactoring:** Implementing/updating backend modules (`service.py`, `repository.py`, `handler.py`, `stalls.json`, `seed.py`), frontend modules (`rules.js`, `main.jsx`, `api.js`), SAM template updates, and PowerShell helper scripts.
- **Debugging & testing:** Writing and running Python unit tests, offline Lambda contract tests, Node rule tests, and Playwright two-tab browser E2E checks.
- **Documentation:** Drafting README, architecture overview, local AWS guide, limitations, technical explanation, and the demo script.

## Human Review & Ownership

All generated code, test results, and architecture choices should be reviewed and understood by the developer before final submission. Use [TECHNICAL-EXPLANATION.md](TECHNICAL-EXPLANATION.md) as a concise study guide for the exact algorithms and trade-offs implemented in this repository.

No AI tool was given access to live AWS credentials, and no cloud resources were deployed without explicit approval.
