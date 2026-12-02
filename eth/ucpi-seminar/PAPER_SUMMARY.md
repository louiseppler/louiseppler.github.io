# DrawTalking paper summary for implementation

## Paper

Karl Toby Rosenberg, Rubaiat Habib Kazi, Li-Yi Wei, Haijun Xia, and Ken Perlin. “DrawTalking: Building Interactive Worlds by Sketching and Speaking.” UIST 2024. DOI: 10.1145/3654777.3676334.

## What the system is

DrawTalking explores building interactive visual worlds through freehand sketching, direct manipulation, and natural language narration. A user can describe a scene while drawing, then use language to label sketches and tell those labeled objects how to behave. Speech serves both as narration for an audience and as input to the system. The design aims to feel fluid and exploratory instead of requiring users to define a complete end goal first.

The prototype in the paper is an iPad multi-touch application. It uses speech recognition and a separate local service for natural language parsing. This project will instead be a static website with no backend: interaction, example speech input, parsing, simulation, and persistence must run in the browser. Browser speech recognition may be offered when available, but the core experience must still work with typed text and scripted local parsing. Do not rely on server calls or an external AI model.

## Core concepts to preserve

- **Sketches are the user's representation.** Create rough freehand drawings on a canvas. Each sketch is an independently movable object; its visual appearance does not determine its meaning.
- **Labels give sketches meaning.** Nouns name objects. Adjectives and adverbs can describe or modify their properties. Users can label with spoken phrases and direct selection/linking, and can revise labels later.
- **Narration becomes editable commands.** Users enter a phrase, choose when it is ready, inspect how it was interpreted, correct object references, then explicitly confirm or discard it. Never execute a command merely because speech or text was entered.
- **Behavior is composable.** Commands can animate objects, change state, respond to events, and form rules. Direct manipulation remains available while behavior runs.
- **Show system understanding.** Transcript/history and a semantic interpretation view make the current input, object matches, and commands visible and correctable.
- **Keep the process open-ended.** Let users draw, label, command, edit, and try the simulation in any order. No setup wizard or fixed target artifact is required.

## Paper design goals

1. Make minimal assumptions about user intent and representation; keep the user in control of content and behavior.
2. Support flexible, mutable, fluid, playful work, including improvisation, quick changes, and iteration in any order.
3. Be transparent and error tolerant: show what the system understood and provide ways to correct or recover.
4. Provide programming-like capability without a coding interface.

## Interaction and UI elements described

- A freeform drawing canvas, with independently selectable and movable sketches.
- A transcript area for current speech/text and history. Text can be edited and reused for labeling.
- A semantics/command preview that exposes roles such as actor, action, target, timing, and conditions. Users can relink a role to a different sketch before execution.
- Explicit controls to stage/preview, confirm, discard, toggle speech recognition, and pause/resume simulation.
- Direct labeling patterns such as “this is a boy,” plus selecting a sketch and linking it to a word in the transcript. Direct linking should also support correction and removing a label.
- A way to find/select objects by label, and inspect, enable, disable, or remove active commands and rules.
- Touch/drag participation in the running scene, so the user can influence the simulation.

## Language and behavior scope in the paper

The paper's language system maps input through three conceptual stages: raw language parse (S1), a generic semantic-role structure with object references (S2), and an application-specific executable command (S3). Its NLP implementation uses spaCy and coreference tooling on a local server; those dependencies are not suitable for the required backend-free site. Implement a small, deterministic browser-side grammar and make its supported patterns visible and easy to extend.

The paper describes these behavior families:

- Animations: move, follow, rotate, jump, and flee.
- State changes: create and transform; “become” can modify labels, and “transform into” can change representation.
- Events: collision and button press.
- Conditions/comparisons: equal and exceed.
- Modifiers: conjunction for simultaneous actions, “and then” for sequences, prepositions for spatial targets, timed actions, finite or endless loops, and stop/cancel commands.
- Rules: “when/as/after” an event occurs, run a command. Rules may be created before all relevant objects exist and take effect as the scene changes.

This is a broad research prototype, not a requirement to reproduce the paper's full NLP or production-quality physics. Build a coherent subset in increments, with clear data structures and an explicit unsupported-command response. A minimal first slice should support drawing, labeling, previewing, confirming, and one or two visible deterministic actions; add rules and richer grammar in later steps.

## Static website implementation decisions

- Use only browser-delivered HTML, CSS, and JavaScript/TypeScript. No API, server, or required network dependency at runtime.
- Keep source in several small, purpose-specific files so a person can fine tune the prototype: page structure, styling, canvas/sketch model, language parsing, command execution, and browser storage should have clear boundaries.
- Store the world and command data in browser storage (for example localStorage), with a visible reset/export affordance if practical. Persistence is local to the browser and is not synchronization.
- Keep command parsing deterministic, inspectable, and modest in scope. Provide typed input even if speech recognition is unavailable or denied.
- Treat speech recognition as optional progressive enhancement. User action controls when recognized text is staged and when a command is confirmed.
- Keep source comments and names understandable; prefer straightforward logic over a framework or opaque parser for this prototype.

## Suggested step-by-step build order

1. Establish the static page layout and responsive visual style: canvas, transcript/command panel, and simple tool controls.
2. Add freehand drawing, sketch selection, moving, deleting, and a basic object model with labels and properties.
3. Add editable transcript input and direct sketch-to-word labeling; allow changing and removing links.
4. Parse a deliberately small set of sentences into a previewable semantic command. Resolve nouns against labels and show unmatched or ambiguous references.
5. Add explicit confirm/discard, plus a small deterministic animation set and pause/resume controls.
6. Add event rules and additional grammar/modifiers, with a visible list of active rules and a way to revise/remove them.
7. Add optional browser speech recognition and local save/restore without making either necessary for the basic workflow.

## Fidelity boundaries and open choices

- The original is multi-touch/tablet-oriented; a static site should adapt the same direct manipulation to mouse, touch, and keyboard.
- No server means no spaCy dependency or robust general-purpose natural-language understanding. Keep parsing local and explain unsupported forms in the UI.
- The paper emphasizes semantic transparency and user confirmation. These should remain core even when the command vocabulary is small.
- The paper's examples include pond hopping, fetch, windmills, Pong/Breakout, and day/night transformations. These are useful sample scenarios, not mandatory fixed app modes.
- Aim for a prototype that is easy to alter, not a full recreation of every primitive or study result.
