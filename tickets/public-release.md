Status: done

# Night Train release preparation

## Goal
Give visitors a motion preview, a reduced-motion still and a direct download of the finished movie.

## Files this ticket may touch
- README.md
- docs/preview.gif
- docs/preview.png

## Done when
The local links resolve, the README renders on GitHub and the full test suite passes. The preview is an excerpt from Night-Train-V2.mp4. The download targets v2.0.0.

## Test
    ./test.sh
    node tools/benchmark-film.js

## Notes from the director
The owner authorized direct release preparation. No production renderer changes.
