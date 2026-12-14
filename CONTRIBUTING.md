# Contributing to openLyft

Thank you for considering contributing to **openLyft**! Contributions of all kinds—bug fixes, new features, exercise catalog improvements, accessibility enhancements, tests, and documentation—are welcome.

By participating in this project, you agree to abide by the [Code of Conduct](CODE_OF_CONDUCT.md).

## Getting Started

### Prerequisites

- Node.js 20+ and npm
- Git

### Local Setup

1. Fork the repository on GitHub and clone your fork:

```bash
git clone https://github.com/<your-username>/openLyft.git
cd openLyft
npm install
```

2. Create a feature or fix branch from `main`:

```bash
git checkout -b feat/your-change
```

3. Start the development server:

```bash
npm run dev
```

## Development Workflow

### Verification Checklist

Before opening a pull request, run the full verification suite:

```bash
npm test
npm run lint
npm run build
```

- **Unit & Integration Tests**: Add or update Vitest tests (`*.test.ts` / `*.test.tsx`) alongside your changes, especially for pure training math, bodyweight biomechanics, importers/exporters, sync logic, and UI workflows.
- **Offline-First Design**: Keep core workout logging, routines, and analytics functional without network access. Network features (cloud sync, WebDAV, Web Push, openSuite bridge) must remain strictly optional.
- **Design System & Accessibility**: Follow the Two-Tier Liquid Glass architecture in [DESIGN.md](DESIGN.md) and the WCAG 2.1 AA commitments in [ACCESSIBILITY.md](ACCESSIBILITY.md) (keyboard support, semantic HTML/ARIA, touch target sizing, and `prefers-reduced-motion` support).
- **Exercise Catalog & Vector Art Scripts**: If you update exercise metadata, biomechanics load percentages, or pose art sources, rebuild and verify the compressed bundles with `npm run exercise-db:build` and `npm run exercise-art:build`.

### Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/) for clear, scannable history:

- `feat(scope): short summary`
- `fix(scope): short summary`
- `docs(scope): short summary`
- `refactor(scope): short summary`
- `test(scope): short summary`
- `chore(scope): short summary`

### Submitting a Pull Request

1. Keep pull requests focused on a single concern so they are easy to review.
2. Describe **what** changed, **why** it is needed, and how you tested it.
3. Include screenshots or recordings for visual or UI changes.
4. Ensure all tests and lint checks pass cleanly.

## Reporting Bugs & Requesting Features

Please use the structured GitHub issue templates when opening an issue:

- **Bugs**: Use the **Bug Report** template with reproduction steps, expected vs. actual behavior, hosting/sync mode, browser/OS/PWA details, and any console errors.
- **Feature Requests**: Use the **Feature Request** template describing the training workflow or problem you want to solve before investing in large changes.
- **Exercise Catalog / Biomechanics / Art**: Use the **Exercise Catalog Update** template for new exercises, muscle mappings, bodyweight load percentages, or CC BY-SA 4.0 vector pose art.
- **Security Issues**: Do **not** report security vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md) instead.

## Licensing & Asset Hygiene

- openLyft is licensed under **AGPL-3.0-or-later** (see [LICENSE](LICENSE)). By submitting a contribution, you agree that your work will be licensed under the same license.
- **No proprietary media**: Do not add, copy, hotlink, or bundle proprietary exercise photos, GIFs, or videos (including Gym Visual media). Any exercise artwork or dataset additions must use an AGPL-3.0-compatible or appropriately attributed free license (such as CC BY-SA 4.0 or MIT) and be documented in [NOTICE.md](NOTICE.md) and [CREDITS.md](CREDITS.md).
- The automated `src/lib/__tests__/license-hygiene.test.ts` suite enforces these requirements.
