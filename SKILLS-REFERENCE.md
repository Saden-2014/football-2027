# SKILLS REFERENCE — FOOTBALL 2027

How this was built. I read written coaching descriptions of each movement and
worked from those. **I did not watch or analyse any video**: there is no video
playback or frame-by-frame tool available to me in this environment, so nothing
here is claimed as a frame-by-frame analysis. Where a source was a video-only
page it is marked "video only, not watched" and was not used for the mechanics.

Sources actually read:
- Roulette — soccer-training-info.com/the_roulette_move_by_zidane (step-by-step text)
- Step over — soccercoachingpro.com/step-over-soccer (six-step text guide)
- Drag back — news.bbc.co.uk/sportacademy drag back page (text; the page body was
  mostly images, so the mechanics below lean on the search summary plus the
  general coaching description of a sole drag back)
- Rainbow — onlinesocceracademy.com/soccer-how-to-do-a-rainbow (written key points)
- Ball roll, knock-up, REMOVE BG — no dedicated written source was read; these
  come from the movement descriptions in his prompt and the existing build.

Shared rules for every skill (the state machine in game.js):
NORMAL_DRIBBLE -> SKILL_PREPARATION -> (BALL_LIFT | BALL_CONTROL | PLAYER_ROTATION)
-> SKILL_COMPLETION -> BALL_RECOVERY -> NORMAL_PLAY -> NORMAL_DRIBBLE.
One skill at a time; the ball is attached to the body only while the skill owns
it; every skill ends with the ball at his feet; any interruption (tackle, ball
taken, move overrunning by 0.6 s) drops to BALL_RECOVERY, so no state can lock.

| skill | trigger | duration | ball path | final state |
|---|---|---|---|---|
| REMOVE BG (knock) | tap pitch / G | 0.85 s | rolled from 0.45 m to 1.30 m in front, held, brought back to 0.48 m | his feet, possession kept |
| ball roll | swipe left/right / Y | 0.50 s | slides sideways to 0.95 m and back to 0.50 m, on the ground | his feet, possession kept |
| step over | swipe up-left/up-right / U | 0.62 s | still at 0.52 m while the leg swings over it, then pushed 0.75 m to the far side | his feet, possession kept |
| drag back | swipe down-left/down-right / H | 0.70 s | from 0.50 m back past his standing foot to -0.45 m while he turns 180 deg | his feet, possession kept |
| roulette | swipe down / T | 0.62 s | orbits at 0.52 m, swinging 0.34 m to his right through a 180 deg body turn | his feet, possession kept |
| knock-up / lift | I | 1.15 s | rises in front of him 0.45 m out to 2.08 m (above the head), holds, comes back down | his feet, possession kept |
| rainbow | swipe up / R | 1.00 s | rises to 2.35 m while drifting 0.95 m forward, then drops to his feet | his feet, possession kept |

Known issues / not done yet:
- The roulette is a 180 deg turn, not the full 360 of the real movement (the
  written source describes a double drag-back with a full spin). One drag is
  implemented; the second drag and the extra 180 deg are not.
- The rainbow keeps the ball attached the whole way. A real rainbow leaves the
  foot and is a loose ball for a moment; this version is deliberately a
  controlled lift so it can never be left floating.
- The step over's leg swing reuses the existing kick animation (0.18 s leg
  swing) rather than a dedicated foot-around-the-ball path.
- The ball is attached by position, so it does not spin while it is held.
- Swipe-angle mapping on touch is written but has only been exercised through
  the keyboard in testing.
