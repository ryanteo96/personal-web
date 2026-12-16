# AGENTS.md

## Git

- Commits are authored by `ryanteo96 <24212425+ryanteo96@users.noreply.github.com>` (set by the SessionStart hook in `.claude/settings.json`; if missing, run `git config user.name ryanteo96 && git config user.email 24212425+ryanteo96@users.noreply.github.com`).
- Never mention Claude, Claude Code or AI generation in commit messages, PR titles/bodies, issues or comments. No `Co-Authored-By`, `Claude-Session`, "Generated with" lines or session links.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues (`ryanteo96/personal-web`), managed with the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root, created when first needed. See `docs/agents/domain.md`.
