# Hans Snake War — Game Center setup

Create these in App Store Connect under **Hans Snake War > Services > Game Center** (in some versions: **Features > Game Center**).
The IDs must match exactly, letter for letter, or the game can't report to them.

## Leaderboard (1)

| Field | Value |
| --- | --- |
| Type | Classic |
| Reference name | High Score |
| Leaderboard ID | `hsw_high_score` |
| Score format type | Integer |
| Submission type | Best score |
| Sort order | High to low |
| Localization: name | High Score |
| Localization: score format suffix | points (singular: point) |

## Achievements (10)

Settings for all of them: **Hidden** No, **Achievable more than once** No.
Images are in `game-center/` (512 x 512 PNG, one per achievement, file name = achievement ID).

| Achievement ID | Reference name / Title | Points | Description before earning | Description after earning | Image |
| --- | --- | --- | --- | --- | --- |
| `hsw_tutorial` | Ready to Rumble | 10 | Finish the tutorial. | You finished the tutorial. | hsw_tutorial.png |
| `hsw_fashion` | Snake Style | 10 | Customize your snake. | You gave your snake a new look. | hsw_fashion.png |
| `hsw_first_kill` | First Bite | 20 | Take out a rival snake. | You took out your first rival. | hsw_first_kill.png |
| `hsw_hunter` | Hunter | 50 | Take out 5 rivals in one game. | You took out 5 rivals in one game. | hsw_hunter.png |
| `hsw_score_1000` | Growing Up | 20 | Reach 1,000 points. | You reached 1,000 points. | hsw_score_1000.png |
| `hsw_score_5000` | Big Snake | 50 | Reach 5,000 points. | You reached 5,000 points. | hsw_score_5000.png |
| `hsw_score_10000` | Titan | 100 | Reach 10,000 points. | You reached 10,000 points. | hsw_score_10000.png |
| `hsw_length_200` | Long Boi | 60 | Grow to a length of 200. | You grew to a length of 200. | hsw_length_200.png |
| `hsw_top_snake` | Top Snake | 80 | Be #1 on the arena leaderboard. | You were the top snake in the arena. | hsw_top_snake.png |
| `hsw_survivor` | Survivor | 60 | Stay alive for 5 minutes. | You survived for 5 minutes. | hsw_survivor.png |

Total: 460 of the 1,000 points Apple allows per game.
