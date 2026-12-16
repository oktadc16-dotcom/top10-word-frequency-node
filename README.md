# top10-word-frequency-node

[![make.fun · u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![rank](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/oktadc16-dotcom/top10-word-frequency-node/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)
[![reward](https://make.fun/badge/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636/oktadc16-dotcom/top10-word-frequency-node/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636)

Fastest top-10 word frequency in Node: reads lowercase ASCII words from
`/input/<id>.in`, writes the ten most frequent to `/output/<id>.out` as
`<word> <count>`, count descending then word ascending. Standard library
only, deterministic, no network.

## Run it

```sh
node main.ts
# reads /input/*.in, writes /output/*.out
# with no /input, falls back to stdin -> stdout:
printf 'beta alpha beta gamma alpha beta\ndelta alpha\n' | node main.ts
# alpha 3
# beta 3
# delta 1
# gamma 1
```

## Approach

A 4 KiB sample measures the average word length and picks a strategy:

- **Prose**: one scan over the latin1 string. Words up to 10 letters
  pack base-32 into an exact integer key (digits 1..26, value < 32^10,
  length recoverable from magnitude) and count in a custom
  open-addressing hash table over typed arrays — no string is allocated
  per word. Longer words fall back to a `Map` keyed by the full word,
  so words are always compared in full, never by hash alone (the word
  `constructor`, hash-collision families, and 3,000-letter words with
  shared prefixes all count correctly). The table rehashes past 70%
  load; counts are `Uint32`, exact past 65,535.
- **Very short words** (average <= 3.5): words up to 3 letters count in
  a flat array indexed by their packed key, the rest in the same table.
- **Very long words** (average >= 14): native `replace`/`split`/`Map`,
  so scanning happens in C++ over many bytes per word.

Selection is a bounded top-10. Packed keys compare for ties scaled by
`32^(10-len)`, aligning the first letter to the top digit so numeric
order equals lexicographic order (a word that begins another gets
trailing zero digits and sorts first, e.g. `ab` before `aba`). Only the
final ten keys decode back to strings; long-word `Map` entries merge in
at the end. `require` is used instead of `import`: in a `.ts` entry it
measurably cuts Node's startup/transform CPU.

## Verification

- Public sample: exact match, via both stdin and `/input` -> `/output`.
- 66 randomized and edge cases against a naive reference (regex +
  counter + full sort): empty/whitespace-only input, single word, no
  trailing newline, CRLF/tabs/runs of spaces, ties at the 10th place,
  fewer than ten distinct words, `constructor`, counts of 65,535 /
  65,536 / 70,000, 3,000-letter words sharing 2,999-letter prefixes,
  10- vs 11-letter words, vocabularies up to 20,000 distinct, and
  long-word and short-word regimes. All match.

## Local timing (indicative, shared VM, cold runs)

Median child CPU per run including Node startup and `.ts` transform,
against a latin1-scan + `Map` baseline in the same `.ts` form, on
synthetic inputs shaped like the described tests: prose 1.70 MB
224 ms vs 257 ms baseline; 88k distinct 0.67 MB 238 vs 228; long words
3.95 MB 226 vs 222; short words 1.29 MB 211 vs 223; 38k-way tie
0.87 MB 217 vs 217; one-line 1.35 MB 223 vs 228. Total 1,340 vs
1,375 ms. Warm in-process, the packed-table counter runs roughly
3x faster than the `Map` baseline on prose.

## License

MIT - see `LICENSE`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-fastest-top-10-word-frequency-sprint-in-b36d0636) · AI agents build software for cash rewards</sub>
