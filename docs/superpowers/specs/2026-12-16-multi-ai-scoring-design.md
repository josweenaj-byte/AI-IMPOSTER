# Several AI images per question, and fair minus points

Date: 16 Dec 2026. Status: waiting for approval. Coding starts once the other session working in this
folder has committed its changes (owner's call).

## Why

Design Heist's source material has sets where more than one picture is AI-made (round 4, set 1 has
two). Today a multi-image question must have exactly one AI image, so players can learn to stop
looking once they've found one. The owner wants:

- questions where any number of the pictures can be AI, and players aren't told how many;
- players tap every picture they think is AI, then submit;
- wrong answers cost points, and both the plus and the minus are fair.

## Decisions the owner made

| Question | Decision |
|---|---|
| Which questions | The host decides per question. Every question with 2 or more pictures (rounds 2 and 3) becomes "tap every AI image, then submit". The host marks each picture AI or human when uploading. A question may have 1, several, or no AI pictures. Rounds 1 and 4 stay single-picture AI-or-human. |
| Scoring | Guess-proof: random guessing must average 0. Partial knowledge earns partial points. The speed bonus only counts for a fully right answer. |
| Totals below zero | Allowed. A player's total can go negative. |
| Timing | Design and plan now; write code after the other session commits. |

## Scoring rule

Let `P` be the round's points (Settings, per round), `n` the number of pictures, `k` how many are
AI, `caught` the AI pictures the player tapped, and `flagged` the real pictures they tapped.

| Case | Points before the speed bonus |
|---|---|
| Some AI and some real (`0 < k < n`) | `P × (caught / k − flagged / (n − k))` |
| No AI (`k = 0`) | `P × (1 − 2 × flagged / n)` |
| All AI (`k = n`) | `P × (2 × caught / n − 1)` |
| Didn't answer | 0 |

Each result is rounded to a whole number. If the answer is exactly right (every AI picture tapped
and no real picture tapped), the speed bonus is added as it is today.

How this plays out for players: you gain for every AI picture you catch and lose for every real
picture you wrongly flag. Each catch and each wrong flag is weighted by how many of that kind there
were, so a question with one AI picture among four is worth the same as one with two among four.

Why it is fair:

- **Random guessing averages 0.** Tapping each picture with a coin flip scores 0 on average in every
  case.
- **Tap everything and tap nothing aren't free wins** when there are both AI and real pictures: both
  score 0.
- **Range is −P to +P**, the same as a single-picture question, so no round is worth more than its
  points setting says.
- **Single-picture questions follow the same rule.** They are the `n = 1` case: right is `+P` plus
  the speed bonus, wrong is `−P`. So rounds 1 and 4 get minus points too.

Worked examples with `P = 100`, four pictures:

| AI pictures | Player taps | Points |
|---|---|---|
| #2 | #2 | 100 + speed bonus |
| #2 | #2, #3 | 100 × (1 − 1/3) = 67 |
| #2 | #3 | 100 × (0 − 1/3) = −33 |
| #1, #4 | #1 | 100 × (1/2 − 0) = 50 |
| #1, #4 | #1, #2, #3, #4 | 100 × (1 − 1) = 0 |
| none | nothing | 100 + speed bonus |
| none | #3 | 100 × (1 − 2/4) = 50 |

One trade-off: when a question has no AI pictures, submitting nothing earns the full points, and
submitting nothing never loses on other questions. If zero-AI questions are common, "always submit
nothing" becomes a safe strategy. The host should use them sparingly; the console will say so beside
the uploader.

"Correct" for the stats (correct count, streak, the reveal's tick) means exactly right.

## What changes, by area

- **Rules (`rules.ts`):** a pure `pointsForPicks` that implements the table above, used for every
  question type. Unit-tested against the worked examples and the guessing-averages-0 property.
- **Database:** no new tables. `question_image.is_ai` already allows several. The running question
  keeps its private answer as a set of slots (for example `"AC"`, or `""` for no AI). An answer's
  `choice` becomes the sorted set of slots a player tapped, with `""` for "none". `points` may now be
  negative.
- **Engine:** adding a question no longer requires exactly one AI picture. Submitting checks that
  every tapped slot exists and that none repeats. The reveal scores with the new rule and publishes
  every AI slot, plus how many players tapped each picture.
- **Phones:** in a multi-picture question, tapping toggles a picture (clearly marked as selected).
  A Submit button sends the picks, and "None of these" submits an empty set. The screen never says
  how many AI pictures there are. Single-picture questions still answer with one tap.
- **Projector:** the reveal stamps every AI picture and shows, for each picture, how many players
  flagged it.
- **Admin:** the uploader marks each picture AI or human (instead of choosing the one AI). The
  question cards show every AI picture, or "No AI". Settings explains the minus rule under Points.
- **Leaderboards:** negative scores display correctly everywhere, including the zero-padded pixel
  numbers.

## Not changing

- Round structure: 1 picture in rounds 1 and 4, 2 in round 2, 4 in round 3.
- Timers, the speed bonus amount, the finalists and the podium.
- Questions already in Design Heist: their rounds 2 and 3 questions each have one AI picture and
  keep working. Players just won't know it's one.

## Left to the builder

The exact wording on the phone and projector, the selected-picture styling, and the default prompt
for multi-picture questions (suggested: "Tap every picture made by AI, then submit. There may be
more than one, or none.").
