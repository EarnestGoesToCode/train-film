#!/bin/sh
# Runs the unit tests. A ticket may name a narrower command.
# Concurrency is held to 3: several tests render frames against the wall
# clock, and running the whole suite at once starved the 25 ms vignette
# check (7.6 ms alone, 29.5 ms under load).
exec node --test --test-concurrency=3