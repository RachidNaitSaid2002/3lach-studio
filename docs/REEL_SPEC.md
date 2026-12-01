# Reel spec
1080x1920, 30 fps, H.264 + AAC, length = voice length + about 1 s. Output under 50 MB (Telegram bot upload limit).
Keep text inside a safe zone: about 250 px top, 400 px bottom, 120 px right (check on a real phone).

## Structure (follows the script lines)
1. hook (first 2 s): biggest type, immediate movement, impact sound
2. context  3. explain (one scene per line)  4. honesty ("what we don't know", calmer)
5. advice (checklist card)  6. question  7. end card with follow line

## Scene library (parameterised components)
HookTitle, BigNumber, Timeline, FlowDiagram (attacker/user/server icons), PhoneMockup (generic, invented UI),
AlertCard, Checklist, QuoteEvidence (source name), QuestionCard, EndCard.

## Camera
Virtual camera over a scene canvas: push-in, pull-out, pan, whip transition, shake on shocks, parallax layers.
One main move per scene. Movement supports reading; text must stay readable.

## Captions
Word-by-word highlight synced to the voice, max 2 lines, correct RTL with Latin words inside.
Use the approved script text, never the transcription text.

## Sound
SFX on events only (impact, whoosh, pop, tick, alert), defined in assets/sfx/map.json.
Optional music bed, ducked under the voice. Voice stays clearly on top, loudness about -14 LUFS.

## Disclosure
The voice is AI generated: remind the owner to use Instagram's AI label.
