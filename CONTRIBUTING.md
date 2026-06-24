# Contributing to MCF

Thank you for your interest in contributing. These guidelines keep the project history clean and reviews manageable.

## Branch naming

Use one of these prefixes followed by the issue number and a short slug:

```
feat/<issue>-<slug>    # new functionality
chore/<issue>-<slug>   # maintenance, tooling, docs
fix/<issue>-<slug>     # bug fixes
```

Examples: `feat/12-game-board`, `chore/4-docs`, `fix/17-ws-reconnect`.

## One concern per PR

Each pull request must address a single, self-contained concern. Do not bundle unrelated changes (e.g., a feature plus a refactor plus a docs update) in one PR.

## Commit messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <short description>

[optional body]

[optional footer(s)]
```

Common types: `feat`, `fix`, `chore`, `docs`, `refactor`, `test`, `ci`.

## Required local checks

Run these commands and confirm they all pass before opening a PR:

```sh
npm run format        # auto-format (commit the result)
npm run format:check  # must exit 0
npm run lint          # must exit 0
npm run typecheck     # must exit 0
npm test              # must exit 0
npm run build         # must exit 0
```

## Before merging

- The PR must be linked to an open issue.
- CI must be green on the PR branch.
- At least one maintainer approval is required.

## License

By submitting a contribution you agree that your work will be licensed under the project's dual MIT OR Apache-2.0 license. See [LICENSE-MIT](LICENSE-MIT) and [LICENSE-APACHE](LICENSE-APACHE).
