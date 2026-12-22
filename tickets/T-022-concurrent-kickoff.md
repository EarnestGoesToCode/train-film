Status: in progress (qwen-1)

# T-022: Document the proven concurrent worker workflow

## Goal
Remove the obsolete one-worker rule from the starter prompt for future film production. Keep it brief.

## Files this ticket may touch
- KICKOFF.txt

## Done when
- In KICKOFF.txt replace only the serial-worker paragraph. Allow up to two concurrent local workers sharing one Ollama Qwen4 model, separate git worktrees and disjoint ticket files, one ticket per worker. State the 128K OpenCode budget per worker with automatic compaction, require review and merge one at a time. Mention startup discovery retries and that a persistent error must be investigated before redispatch. Do not assume a memory failure. Keep this paragraph under 100 words. No changes to other instructions or project files.

## Test
```
grep -i '128K' KICKOFF.txt && grep -i 'concurrent' KICKOFF.txt && ! grep -i 'ONE worker at a time' KICKOFF.txt
```

## Notes from the director
Documentation only. Just read KICKOFF.txt, edit that paragraph, run the grep checks, commit and finish.
