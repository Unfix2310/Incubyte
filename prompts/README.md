# AI Conversation Exports (`prompts/`)

This directory preserves the AI sessions used on the TicketCraft assessment, grouped by tool in chronological workflow order. Files are stored verbatim as exported or referenced by public share links, with only permitted redactions applied (local filesystem home paths and personal email addresses).

## Workflow Sequence

1. **Gemini — Product Research**
   - `gemini/product-research-share-link.txt`: Initial product & domain research share link (`https://share.gemini.google/QlzCW5wfzZHM`).
2. **Google Stitch — UI Design**
   - `stitch/ticketcraft-design-export.zip` & `stitch/README.md`: Complete latest Stitch design export (`stitch_modern_event_ticketing_platform (2).zip`), preserved untouched (Google Stitch exports screen HTML/PNG artifacts rather than a standalone conversation transcript).
3. **Claude — Architecture, Specification & Review**
   - `claude/session-1-share-link.txt`: First Claude conversation (architecture discussion, trade-offs, and `SPEC.md` / `PLAN.md` / `AGENTS.md` drafting until token limit).
   - `claude/session-2-share-link.txt`: Continuation Claude conversation after hitting the first session's token limit (final specification adjustments and post-implementation review).
4. **Antigravity — TDD Implementation & Verification**
   - *(Note: Antigravity currently has no separate markdown/text export free of internal JSONL metadata/tool records, so the complete local `transcript_full.jsonl` logs are preserved verbatim.)*
   - `antigravity/session-1-20261212-0554Z-8ffb54ff.jsonl`: Primary implementation session (`S0`–`S17`, `R3` container/performance/CI, commit attribution rewrite, and post-review TDD fixes).
   - `antigravity/session-2-20261212-0959Z-d6cbe81e.jsonl`: Brief secondary session in this workspace covering running the local app and locating the organizer/admin dashboard.

## Redactions Applied

- Local home directory paths redacted to `<HOME>` in Antigravity `.jsonl` transcripts.
- Personal email address redacted to `<PERSONAL_EMAIL>` in Antigravity `.jsonl` transcripts (`git` commit author headers).
