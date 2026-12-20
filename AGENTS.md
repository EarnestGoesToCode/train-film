# Crew rules

This project is built by a crew: one director and two workers. The director is any
capable agent, run by the human; the crew does not care what model it is.
The workers are local and free, started by crew/dispatch.mjs. The director plans
and judges; the workers write all code.

## Roles
- **director**: any capable agent, run by the human. Plans, writes tickets,
  reviews diffs, merges into main. Never writes or edits code — the only
  files it writes are in tickets/.
- **qwen-1, qwen-2**: two local workers. Each writes code and tests for one
  ticket at a time, in its own git worktree (.worktrees/qwen-1 on branch
  crew/qwen-1, .worktrees/qwen-2 on crew/qwen-2).

## What the director needs to be able to do
Stated as requirements of the tool, not of a brand:
- run shell commands in the background;
- read PNG images — the visual review depends on it;
- read and write files.

If the director cannot see images, the visual tickets cannot be reviewed, and
the human must look at the stills instead.

## Rules
1. **Tickets are files.** Every piece of work is a ticket in tickets/, from TEMPLATE.md.
2. **No shared files at once.** Two open tickets never list the same file.
3. **Tests, not claims.** A ticket is done only when its test has been run by the director
   or by crew/dispatch.mjs, not just by the worker, and passed.
4. **Director merges.** Only the director merges a worker branch into main, after reading the diff.
5. **Send back, with notes.** A failed review goes back to the same worker with short,
   specific notes. After three send-backs, the director asks the human.

## Running tests
`./test.sh` runs the whole suite from the folder it is run in. A ticket may name a
narrower command.

## Ticket status
Each ticket's first line says `Status: open | in progress (qwen-N) | review | done`.

## Cost
The workers are free and local. The director is not. Whatever runs the director
should write its own cost into `.crew/director.json` at the end of a session, as
free-form JSON of string and number fields, for example:

    { "model": "...", "sessionHours": 1.8, "note": "..." }

`crew/stats.mjs` passes the file to the dashboard untouched. No director can
measure this for itself from inside, so it is written by hand or by whatever
wrapper runs the director.

## The session loop
In order:
1. Read BRIEF.md and the ticket statuses: `grep -H '^Status:' tickets/T-*.md`.
   Done tickets stay done.
2. Review what waits on the worker branches: `git log --oneline main..crew/qwen-1`
   (and qwen-2). Commits there wait for your review.
3. Merge or send back (see Reviewing).
4. Give each idle worker its next ticket (see Handing out a ticket).

After each merge, report to the human in two or three lines. Ask only when
a choice changes the goal.

## Handing out a ticket
1. Write it from tickets/TEMPLATE.md: exact files, names, numbers and a test.
   Two open tickets never share a file. Set `Status: in progress (qwen-N)`
   and commit it on main.
2. Run `node crew/dispatch.mjs qwen-N T-NNN` as a background command, and
   wait for it to finish. Do not poll it. Both workers can run at once.
   The script updates the worker's branch to main, runs the worker, runs the
   whole test suite, checks that only the ticket's files changed, and prints
   a short report.

`CREW_MINUTES` sets the per-run cap. 90 is a better default than the
script's 60: a run that is cut off leaves the work uncommitted and reports
failure even when the tests passed.

## Reviewing
- `READY FOR REVIEW` means the script itself saw the tests pass. Do not
  rerun them.
- Read `git diff --stat main...crew/qwen-N`, then only the parts of the diff
  that carry risk. Do not read whole files or the worker's log unless
  something is wrong.
- Visual ticket: look at ONE still, the frame that shows the change best:
  `crew/still.sh qwen-N 600`, then read the PNG it prints. A second still
  only if the first one looks wrong.
- Good: `git merge --no-ff crew/qwen-N -m "Merge T-NNN: ..."`, run
  `./test.sh` once on main, set `Status: done`, commit.
- Not good: add a short `### Send-back N` to the ticket's notes, commit, and
  run `node crew/dispatch.mjs qwen-N T-NNN --send-back`. After three
  send-backs, ask the human.
- A ticket's Done-when must list every file the worker will have to touch,
  test files included, or the dispatch check fails the run for a file
  outside the ticket.

## Polish rounds
Once the features of the brief are all in the frame, the director repeats:
1. Run `node tools/contact-sheet.js` and look at the one grid image.
2. Pick the two worst things in it.
3. Write one ticket for each, with exact numbers and a measurable test.
4. Merge them.
5. Shoot the sheet again.

Stop when a round turns up nothing worth a ticket, or when the human says
to ship. A send-back must carry numbers, not adjectives: "the foam is a
chessboard of 1.7 m cells; use smooth value noise at texScale 2.5" is a
send-back; "make the foam look better" is not.

## Shipping
- `node render.js --all` writes the 900 frames and `out/film.mp4`.
- `node crew/stats.mjs --with-tests` refreshes the dashboard's numbers.
- `node tools/serve.js` serves `dashboard.html` and the live player at
  `index.html`.