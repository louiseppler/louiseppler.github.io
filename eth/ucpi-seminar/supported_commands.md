# Supported narration commands

Commands are entered in the transcript (or spoken in Dictate mode). Name the
drawn objects first; object references must match their labels.

## Name sketches

- `This is a frog.` — name the most recently drawn strokes `frog`.
- `These are lily pads.` — name the most recently drawn strokes `lily pads`.

## Set speed

- `This butterfly is slow.`
- `This butterfly is fast.`

## Move and interact

- `The frog moves to the lily pad.`
- `The cat follows the butterfly.`
- `The dog flees from the boy.`
- `The dog stops.` — stops an active follow, flee, or move action.
- `The dog jumps, then runs to the ball.` — performs the jump, then moves the dog to the ball.
- `The frog jumps.` / `The frog hops.` / `The frog bounces.` — short hop animation.
- `The wind rotates.` / `The blades spin.` — one full rotation.
- `The cat turns around.`
- `The ball moves up.` / `The ball moves down.`
- `The ball moves left.` / `The ball moves right.`

## Collision rules

- `When wind collides with blades, blades rotate.`
- `When ball collides with wall, wall moves up.`
- `When ball collides with paddle, paddle reflects.` — turns the paddle around.

Collision rules are armed after parsing and fire when the named objects overlap.
The prototype currently supports collision triggers with one action effect from
the list above. These rules do not yet implement paper features such as scores,
object destruction/spawning, timed multi-step sequences, or persistent random
selection among a group of objects.

## User-pressed buttons

1. Draw and name a button sketch: `This is a button.`
2. Draw and name the object it should affect: `This is a dog.`
3. Assign the action: `When the button is pressed, the dog jumps.`
4. Click or tap the named button sketch on the canvas to trigger the action.

Button actions currently support the prototype's one-shot behaviors, such as
jump/hop/bounce, rotate/spin, turn around/reflect, and directional movement.
The button must be named `button` for this example; other button labels can be
used by referencing that exact label in the command.

## Current limits

Each utterance represents one command. `Forever ...` loops and timed actions
are not implemented yet. The supported two-step sequence is a jump followed by
a run, walk, go, or move to a named target. Movement to a target is one-shot;
follow and flee continue until stopped.
