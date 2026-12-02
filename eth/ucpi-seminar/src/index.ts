import { parseNarration, type BehaviorAction } from "./nlp-parser";
import { DrawingSurface } from "./drawing";
import { showParsedInput } from "./semantic-view";
import { BrowserDictation } from "./browser-dictation";

type DrawingTool = "pen" | "eraser";

const canvas = document.querySelector<HTMLCanvasElement>("#drawing-canvas");
const colorInput = document.querySelector<HTMLInputElement>("#pen-color");
const sizeInput = document.querySelector<HTMLInputElement>("#pen-size");
const sizeValue = document.querySelector<HTMLOutputElement>("#pen-size-value");
const placeholder = document.querySelector<HTMLDivElement>("#canvas-placeholder");
const clearButton = document.querySelector<HTMLButtonElement>("#clear-canvas");
const colorSwatch = document.querySelector<HTMLSpanElement>(".color-swatch");
const transcriptInput = document.querySelector<HTMLTextAreaElement>("#transcript-input");
const semanticDiagram = document.querySelector<HTMLDivElement>("#semantic-diagram");
const diagramEmpty = document.querySelector<HTMLDivElement>("#diagram-empty");
const objectList = document.querySelector<HTMLDivElement>("#object-list");
const diagramModeButton = document.querySelector<HTMLButtonElement>("#diagram-mode");
const applyNameButton = document.querySelector<HTMLButtonElement>("#apply-name");
const runActionButton = document.querySelector<HTMLButtonElement>("#run-action");
const armRuleButton = document.querySelector<HTMLButtonElement>("#arm-rule");
const namingStatus = document.querySelector<HTMLSpanElement>("#naming-status");
const clearTranscriptButton = document.querySelector<HTMLButtonElement>("#clear-transcript");
const muteDictationButton = document.querySelector<HTMLButtonElement>("#mute-dictation");
type InputMode = "write" | "dictate";
let inputMode: InputMode = "write";
let browserDictation: BrowserDictation | null = null;
let clearTranscriptOnNextSpeech = false;
let drawingInProgress = false;
let pendingNamingLabel: string | null = null;
let diagramMode: "commands" | "objects" = "commands";
let currentNameLabel: string | null = null;
let currentAction: { kind: "move"; subject: string; target: string } | { kind: "sequence"; subject: string; firstAction: BehaviorAction; target: string } | { kind: "targetBehavior"; subject: string; target: string; action: "follow" | "flee" } | { kind: "behavior"; subject: string; action: BehaviorAction | "stop" } | { kind: "property"; subject: string; property: "slow" | "fast" } | null = null;
type ArmedRule = { sentence: string; firstId: number; secondId: number; actorId: number; actorLabel: string; action: BehaviorAction; touching: boolean; running: boolean };
const armedRules: ArmedRule[] = [];
const activeMovements = new Map<number, { reverse: () => void; cancel: () => void }>();
let currentRule: Extract<ReturnType<typeof parseNarration>, { kind: "rule" }> | null = null;
let currentButtonRule: Extract<ReturnType<typeof parseNarration>, { kind: "buttonRule" }> | null = null;
const buttonActions = new Map<number, { actorId: number; actorLabel: string; action: BehaviorAction }>();
let surface: DrawingSurface | null = null;

function refreshSemanticInput(): void {
  if (!transcriptInput || !semanticDiagram || !diagramEmpty || !applyNameButton || !runActionButton || !armRuleButton) return;
  const parsed = showParsedInput({ transcriptInput, semanticDiagram, diagramEmpty, applyNameButton, runActionButton, armRuleButton, mode: diagramMode, autoExecute: inputMode === "dictate" });
  currentNameLabel = parsed?.kind === "name" ? parsed.label : null;
  currentAction = parsed?.kind === "move" || parsed?.kind === "sequence" || parsed?.kind === "targetBehavior" || parsed?.kind === "behavior" || parsed?.kind === "property" ? parsed : null;
  currentRule = parsed?.kind === "rule" ? parsed : null;
  currentButtonRule = parsed?.kind === "buttonRule" ? parsed : null;
}

function handleRecognizedSpeech(text: string): void {
  if (!transcriptInput) return;
  if (clearTranscriptOnNextSpeech) {
    transcriptInput.value = "";
    clearTranscriptOnNextSpeech = false;
  }
  transcriptInput.value = text;
  refreshSemanticInput();
}

function handleSpeechPause(text: string): void {
  if (!transcriptInput || inputMode !== "dictate") return;
  transcriptInput.value = text;
  refreshSemanticInput();
  const parsed = parseNarration(text);
  if (parsed?.kind === "name") applyNamingCommand(parsed.label);
  else if (parsed?.kind === "move" || parsed?.kind === "sequence" || parsed?.kind === "targetBehavior" || parsed?.kind === "behavior" || parsed?.kind === "property") runActionButton?.click();
  else if (parsed?.kind === "rule") armRuleButton?.click();
  else if (namingStatus) namingStatus.textContent = "No supported command recognized. You can edit the transcript or keep speaking.";

  // Naming's explicit handler clears its text in Write mode; in Dictate mode
  // keep the recognized sentence visible after its effect has been applied.
  transcriptInput.value = text;
  refreshSemanticInput();
  clearTranscriptOnNextSpeech = true;
}

function applyNamingCommand(label: string): void {
  if (drawingInProgress) {
    pendingNamingLabel = label;
    if (namingStatus) namingStatus.textContent = `Finish the current stroke to name it ${label}.`;
    return;
  }
  if (!surface) return;
  const named = surface.nameRecentStrokes(label);
  if (!named) {
    if (namingStatus) namingStatus.textContent = "Draw at least one new line before naming it.";
    return;
  }
  if (namingStatus) namingStatus.textContent = `Named drawing as ${named.label}`;
  if (diagramMode === "objects") showObjects();
}

function finishPendingNaming(): void {
  if (drawingInProgress || !pendingNamingLabel) return;
  const label = pendingNamingLabel;
  pendingNamingLabel = null;
  applyNamingCommand(label);
}

transcriptInput?.addEventListener("input", refreshSemanticInput);

clearTranscriptButton?.addEventListener("click", () => {
  if (transcriptInput) {
    transcriptInput.value = "";
    clearTranscriptOnNextSpeech = false;
    browserDictation?.clearCurrentUtterance();
    refreshSemanticInput();
    if (inputMode === "dictate") transcriptInput.focus({ preventScroll: true });
  }
});

document.querySelectorAll<HTMLButtonElement>("[data-input-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    inputMode = button.dataset.inputMode === "dictate" ? "dictate" : "write";
    document.querySelectorAll<HTMLButtonElement>("[data-input-mode]").forEach((modeButton) => {
      const isActive = modeButton === button;
      modeButton.classList.toggle("active", isActive);
      modeButton.setAttribute("aria-pressed", String(isActive));
    });
    if (inputMode === "dictate") {
      browserDictation?.stop();
      browserDictation = new BrowserDictation(handleRecognizedSpeech, handleSpeechPause, (status) => {
        if (namingStatus) namingStatus.textContent = status;
      });
      const started = browserDictation.start();
      if (muteDictationButton) {
        muteDictationButton.hidden = !started;
        muteDictationButton.textContent = "Mute";
        muteDictationButton.setAttribute("aria-pressed", "false");
      }
      transcriptInput?.focus({ preventScroll: true });
    } else {
      browserDictation?.stop();
      browserDictation = null;
      if (muteDictationButton) muteDictationButton.hidden = true;
      if (namingStatus) {
      namingStatus.textContent = "Write mode · apply actions when ready.";
      }
    }
  });
});

muteDictationButton?.addEventListener("click", () => {
  if (!browserDictation) return;
  const isMuted = muteDictationButton.getAttribute("aria-pressed") === "true";
  if (isMuted) {
    const resumed = browserDictation.resume();
    muteDictationButton.textContent = "Mute";
    muteDictationButton.setAttribute("aria-pressed", "false");
    if (!resumed && namingStatus) namingStatus.textContent = "Switch to Dictate to restart speech recognition.";
  } else {
    browserDictation.pause();
    muteDictationButton.textContent = "Unmute";
    muteDictationButton.setAttribute("aria-pressed", "true");
  }
});

document.addEventListener("keydown", (event: KeyboardEvent) => {
  if (event.repeat || !event.altKey || event.ctrlKey || event.metaKey || inputMode !== "dictate") return;
  if (event.code === "KeyM" && muteDictationButton && !muteDictationButton.hidden) {
    event.preventDefault();
    muteDictationButton.click();
  } else if (event.code === "KeyC" && clearTranscriptButton) {
    event.preventDefault();
    clearTranscriptButton.click();
  }
});

runActionButton?.addEventListener("click", () => {
  if (!surface || !currentAction) return;
  const action = currentAction;
  const mover = surface.findObject(action.subject);
  if (!mover) {
    if (namingStatus) namingStatus.textContent = `Name an object “${action.subject}” before running this action.`;
    return;
  }
  surface.selectObject(mover.id);
  if (action.kind === "behavior" && action.action === "stop") {
    const movement = activeMovements.get(mover.id);
    if (movement) {
      movement.cancel();
      activeMovements.delete(mover.id);
      if (namingStatus) namingStatus.textContent = `${mover.label} stopped.`;
    } else if (namingStatus) namingStatus.textContent = `${mover.label} is not moving.`;
    runActionButton.disabled = false;
    return;
  }
  if (action.kind === "property") {
    surface.setObjectSpeed(mover.id, action.property);
    if (namingStatus) namingStatus.textContent = `${mover.label} is now ${action.property}.`;
    runActionButton.disabled = false;
    return;
  }
  if (action.kind === "behavior") {
    activeMovements.get(mover.id)?.cancel();
    activeMovements.delete(mover.id);
    runActionButton.disabled = true;
    if (namingStatus) namingStatus.textContent = `${mover.label} is ${action.action === "turn around" ? "turning around" : `${action.action}ing`}…`;
    performBehavior(mover.id, action.action, () => { if (runActionButton) runActionButton.disabled = false; });
    return;
  }
  if (action.kind === "sequence") {
    const target = surface.findObject(action.target);
    if (!target) {
      if (namingStatus) namingStatus.textContent = `Name an object “${action.target}” before running this sequence.`;
      return;
    }
    if (target.id === mover.id) {
      if (namingStatus) namingStatus.textContent = "Choose two different named objects for this sequence.";
      return;
    }
    activeMovements.get(mover.id)?.cancel();
    let moving = true;
    activeMovements.set(mover.id, { reverse: () => {}, cancel: () => { moving = false; } });
    runActionButton.disabled = true;
    if (namingStatus) namingStatus.textContent = `${mover.label} is jumping, then running to ${target.label}…`;
    performBehavior(mover.id, action.firstAction, () => {
      if (!surface || !moving) { runActionButton!.disabled = false; return; }
      let previousTime: number | null = null;
      function runToTarget(timestamp: number): void {
        if (!surface || !moving) { runActionButton!.disabled = false; return; }
        const from = surface.objectCenter(mover.id);
        const to = surface.objectCenter(target.id);
        if (!from || !to) { moving = false; activeMovements.delete(mover.id); runActionButton!.disabled = false; return; }
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const distance = Math.hypot(dx, dy);
        if (distance <= 4) {
          moving = false;
          activeMovements.delete(mover.id);
          runActionButton!.disabled = false;
          if (namingStatus) namingStatus.textContent = `${mover.label} finished the sequence at ${target.label}.`;
          return;
        }
        const elapsed = previousTime === null ? 0 : Math.min((timestamp - previousTime) / 1000, 0.05);
        previousTime = timestamp;
        const step = Math.min(distance, 110 * mover.speedScale * elapsed);
        surface.moveObject(mover.id, dx / distance * step, dy / distance * step);
        checkCollisionRules();
        requestAnimationFrame(runToTarget);
      }
      requestAnimationFrame(runToTarget);
    });
    return;
  }
  if (action.kind === "targetBehavior") {
    const target = surface.findObject(action.target);
    if (!target) {
      if (namingStatus) namingStatus.textContent = `Name an object “${action.target}” before running this action.`;
      return;
    }
    if (target.id === mover.id) {
      if (namingStatus) namingStatus.textContent = "Choose two different named objects for this action.";
      return;
    }
    activeMovements.get(mover.id)?.cancel();
    let previousTime: number | null = null;
    let active = true;
    activeMovements.set(mover.id, { reverse: () => {}, cancel: () => { active = false; } });
    if (namingStatus) namingStatus.textContent = `${mover.label} is ${action.action === "follow" ? "following" : "fleeing from"} ${target.label}. Say “${mover.label} stop” to stop.`;
    function track(timestamp: number): void {
      if (!active || !surface) return;
      const moverCenter = surface.objectCenter(mover.id);
      const targetCenter = surface.objectCenter(target.id);
      if (!moverCenter || !targetCenter) {
        activeMovements.delete(mover.id);
        return;
      }
      const dx = targetCenter.x - moverCenter.x;
      const dy = targetCenter.y - moverCenter.y;
      const distance = Math.hypot(dx, dy) || 1;
      const elapsed = previousTime === null ? 0 : Math.min((timestamp - previousTime) / 1000, 0.05);
      previousTime = timestamp;
      const gap = action.action === "follow" ? 38 : 0;
      const step = Math.min(Math.max(0, distance - gap), 110 * mover.speedScale * elapsed);
      const direction = action.action === "follow" ? 1 : -1;
      if (step > 0) {
        surface.moveObject(mover.id, direction * dx / distance * step, direction * dy / distance * step);
        checkCollisionRules();
      }
      requestAnimationFrame(track);
    }
    requestAnimationFrame(track);
    return;
  }
  activeMovements.get(mover.id)?.cancel();
  activeMovements.delete(mover.id);

  let previousTime: number | null = null;
  const target = surface.findObject(action.target);
  if (!target) {
    if (namingStatus) namingStatus.textContent = `Name an object “${action.target}” before running this action.`;
    runActionButton.disabled = false;
    return;
  }
  if (target?.id === mover.id) {
    if (namingStatus) namingStatus.textContent = "Choose two different named objects for this action.";
    runActionButton.disabled = false;
    return;
  }
  const startCenter = surface.objectCenter(mover.id);
  let destination = surface.objectCenter(target.id);
  if (!startCenter || !destination) { runActionButton.disabled = false; return; }
  let wasReversed = false;
  let moving = true;
  activeMovements.set(mover.id, { reverse: () => { destination = { ...startCenter }; wasReversed = true; }, cancel: () => { moving = false; } });
  if (namingStatus) namingStatus.textContent = `${mover.label} is moving to ${target.label}…`;
  function animate(timestamp: number): void {
    if (!surface || !moving) {
      runActionButton!.disabled = false;
      return;
    }
    const moverCenter = surface.objectCenter(mover.id);
    if (!moverCenter) { activeMovements.delete(mover.id); runActionButton!.disabled = false; return; }
    const dx = destination.x - moverCenter.x;
    const dy = destination.y - moverCenter.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 4) {
      activeMovements.delete(mover.id);
      runActionButton!.disabled = false;
      if (namingStatus) namingStatus.textContent = wasReversed
        ? `${mover.label} turned around and returned.`
        : `${mover.label} reached ${target.label}.`;
      return;
    }
    const elapsed = previousTime === null ? 0 : Math.min((timestamp - previousTime) / 1000, 0.05);
    previousTime = timestamp;
    const step = Math.min(distance, 110 * mover.speedScale * elapsed);
    surface.moveObject(mover.id, dx / distance * step, dy / distance * step);
    checkCollisionRules();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
});

function performBehavior(objectId: number, action: BehaviorAction, onComplete?: () => void): void {
  if (!surface) return;
  if (action === "turn around") {
    surface.turnObjectAround(objectId);
    activeMovements.get(objectId)?.reverse();
    checkCollisionRules();
    onComplete?.();
    return;
  }
  const isDirectionalMove = action.startsWith("move ");
  const objectSpeed = surface.objects.find((object) => object.id === objectId)?.speedScale ?? 1;
  const duration = (action === "jump" ? 700 : isDirectionalMove ? 600 : 1500) / objectSpeed;
  const direction = action === "move up" ? [0, -140] : action === "move down" ? [0, 140] : action === "move left" ? [-140, 0] : [140, 0];
  let startTime: number | null = null;
  let previousProgress = 0;
  function animate(timestamp: number): void {
    if (!surface) { onComplete?.(); return; }
    if (startTime === null) startTime = timestamp;
    const progress = Math.min((timestamp - startTime) / duration, 1);
    if (action === "jump") {
      const offset = -78 * Math.sin(progress * Math.PI);
      const previousOffset = -78 * Math.sin(previousProgress * Math.PI);
      surface.moveObject(objectId, 0, offset - previousOffset);
    } else if (action === "rotate") {
      surface.rotateObject(objectId, Math.PI * 2 * (progress - previousProgress));
    } else {
      const step = progress - previousProgress;
      surface.moveObject(objectId, direction[0]! * step, direction[1]! * step);
    }
    previousProgress = progress;
    checkCollisionRules();
    if (progress >= 1) { onComplete?.(); return; }
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);
}

function checkCollisionRules(): void {
  if (!surface) return;
  armedRules.forEach((rule) => {
    const touching = surface!.objectsOverlap(rule.firstId, rule.secondId);
    if (touching && !rule.touching && !rule.running) {
      rule.touching = true;
      rule.running = true;
      if (namingStatus) namingStatus.textContent = `Collision: ${rule.actorLabel} ${rule.action === "turn around" ? "turns around" : `${rule.action}s`}.`;
      performBehavior(rule.actorId, rule.action, () => { rule.running = false; });
    } else {
      rule.touching = touching;
    }
  });
}

armRuleButton?.addEventListener("click", () => {
  if (surface && currentButtonRule) {
    const button = surface.findObject(currentButtonRule.button);
    const actor = surface.findObject(currentButtonRule.subject);
    if (!button || !actor) {
      const missing = [currentButtonRule.button, currentButtonRule.subject].filter((label) => !surface?.findObject(label));
      if (namingStatus) namingStatus.textContent = `Name ${[...new Set(missing)].map((label) => `“${label}”`).join(" and ")} before assigning this button.`;
      return;
    }
    buttonActions.set(button.id, { actorId: actor.id, actorLabel: actor.label, action: currentButtonRule.action });
    if (namingStatus) namingStatus.textContent = `${button.label} is ready. Click its sketch to make ${actor.label} ${currentButtonRule.action === "turn around" ? "turn around" : `${currentButtonRule.action}s`}.`;
    return;
  }
  if (!surface || !currentRule) return;
  const first = surface.findObject(currentRule.triggerSubject);
  const second = surface.findObject(currentRule.triggerTarget);
  const actor = surface.findObject(currentRule.resultSubject);
  if (!first || !second || !actor) {
    const missing = [currentRule.triggerSubject, currentRule.triggerTarget, currentRule.resultSubject]
      .filter((label) => !surface?.findObject(label));
    if (namingStatus) namingStatus.textContent = `Name ${[...new Set(missing)].map((label) => `“${label}”`).join(" and ")} before arming this rule.`;
    return;
  }
  const duplicate = armedRules.some((rule) => rule.sentence === currentRule!.sentence && rule.actorId === actor.id);
  if (!duplicate) {
    armedRules.push({
      sentence: currentRule.sentence,
      firstId: first.id,
      secondId: second.id,
      actorId: actor.id,
      actorLabel: actor.label,
      action: currentRule.resultAction,
      touching: surface.objectsOverlap(first.id, second.id),
      running: false,
    });
  }
  if (namingStatus) namingStatus.textContent = duplicate ? "This collision rule is already armed." : `Rule armed: ${first.label} collides with ${second.label}.`;
});

function showObjects(): void {
  if (!objectList || !diagramEmpty || !semanticDiagram || !surface) return;
  semanticDiagram.querySelectorAll(".parsed-result").forEach((element) => element.remove());
  diagramEmpty.hidden = true;
  objectList.hidden = false;
  objectList.replaceChildren();
  if (!surface.objects.length) {
    const empty = document.createElement("div");
    empty.className = "object-empty";
    empty.textContent = "Named objects will appear here.";
    objectList.append(empty);
    return;
  }
  surface.objects.forEach((object) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `object-chip${surface?.selectedObjectId === object.id ? " selected" : ""}`;
    button.textContent = `${object.label} · ${object.strokeIds.length} lines`;
    button.setAttribute("aria-pressed", String(surface?.selectedObjectId === object.id));
    button.addEventListener("click", () => {
      surface?.selectObject(object.id);
      showObjects();
    });
    objectList.append(button);
  });
}

diagramModeButton?.addEventListener("click", () => {
  diagramMode = diagramMode === "commands" ? "objects" : "commands";
  diagramModeButton.textContent = diagramMode === "commands" ? "Objects" : "Commands";
  if (objectList) objectList.hidden = diagramMode !== "objects";
  if (diagramMode === "objects") showObjects();
  else refreshSemanticInput();
});

applyNameButton?.addEventListener("click", () => {
  if (!currentNameLabel) return;
  applyNamingCommand(currentNameLabel);
  if (drawingInProgress) return;
  if (transcriptInput) transcriptInput.value = "";
  currentNameLabel = null;
  refreshSemanticInput();
  if (diagramMode === "objects") showObjects();
});

if (canvas && colorInput && sizeInput && sizeValue && placeholder && clearButton && colorSwatch) {
  const context = canvas.getContext("2d");

  if (context) {
    let activeTool: DrawingTool = "pen";
    let isErasing = false;
    let draggingObjectId: number | null = null;
    let previousDragPoint: { x: number; y: number } | null = null;
    surface = new DrawingSurface(canvas, context);
    const drawingSurface = surface;

    function pointFromEvent(event: PointerEvent): { x: number; y: number } {
      const bounds = canvas.getBoundingClientRect();
      return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    }

    function startStroke(event: PointerEvent): void {
      if (event.button !== 0 && event.pointerType === "mouse") return;
      // Keep the transcript's caret focused so macOS Dictation continues
      // inserting spoken words while pointer input is used on the canvas.
      event.preventDefault();
      canvas.setPointerCapture(event.pointerId);
      drawingInProgress = true;
      const point = pointFromEvent(event);
      if (activeTool === "eraser") {
        isErasing = true;
        const erased = drawingSurface.eraseAt(point, Number(sizeInput.value) * 2);
        if (erased) refreshObjects();
        return;
      }
      const objectId = drawingSurface.objectAt(point);
      if (objectId !== null) {
        const buttonAction = buttonActions.get(objectId);
        if (buttonAction) {
          drawingSurface.selectObject(objectId);
          performBehavior(buttonAction.actorId, buttonAction.action);
          checkCollisionRules();
          if (namingStatus) namingStatus.textContent = `${buttonAction.actorLabel} responds to the button.`;
          return;
        }
        draggingObjectId = objectId;
        previousDragPoint = point;
        drawingSurface.selectObject(objectId);
        canvas.style.cursor = "grabbing";
        return;
      }
      drawingSurface.begin(point, colorInput.value, Number(sizeInput.value));
      placeholder.classList.add("hidden");
    }

    function continueStroke(event: PointerEvent): void {
      const point = pointFromEvent(event);
      if (draggingObjectId !== null && previousDragPoint) {
        drawingSurface.moveObject(draggingObjectId, point.x - previousDragPoint.x, point.y - previousDragPoint.y);
        previousDragPoint = point;
        checkCollisionRules();
        return;
      }
      if (activeTool === "eraser") {
        if (isErasing && drawingSurface.eraseAt(point, Number(sizeInput.value) * 2)) refreshObjects();
      } else drawingSurface.continue(point);
      if (drawingSurface.strokes.length) placeholder.classList.add("hidden");
    }

    function refreshObjects(): void {
      if (diagramMode === "objects") showObjects();
      if (drawingSurface.strokes.length === 0) placeholder.classList.remove("hidden");
    }

    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((button) => {
      button.addEventListener("click", () => {
        activeTool = button.dataset.tool === "eraser" ? "eraser" : "pen";
        document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((toolButton) => {
          const isActive = toolButton === button;
          toolButton.classList.toggle("active", isActive);
          toolButton.setAttribute("aria-pressed", String(isActive));
        });
        canvas.classList.toggle("eraser-cursor", activeTool === "eraser");
      });
    });

    colorInput.addEventListener("input", () => {
      colorSwatch.style.backgroundColor = colorInput.value;
    });

    sizeInput.addEventListener("input", () => {
      sizeValue.value = sizeInput.value;
      sizeValue.textContent = sizeInput.value;
    });

    clearButton.addEventListener("click", () => {
      drawingSurface.clear();
      placeholder.classList.remove("hidden");
      refreshObjects();
    });

    canvas.addEventListener("pointerdown", startStroke);
    canvas.addEventListener("pointermove", continueStroke);
    function endPointerAction(): void {
      isErasing = false;
      draggingObjectId = null;
      previousDragPoint = null;
      canvas.style.cursor = activeTool === "eraser" ? "cell" : "crosshair";
      drawingSurface.end();
      drawingInProgress = false;
      finishPendingNaming();
    }
    canvas.addEventListener("pointerup", endPointerAction);
    canvas.addEventListener("pointercancel", endPointerAction);
    canvas.addEventListener("lostpointercapture", endPointerAction);

    let resizeFrame = 0;
    const resizeObserver = new ResizeObserver(() => {
      if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
      resizeFrame = window.requestAnimationFrame(() => {
        drawingSurface.resize();
        if (drawingSurface.strokes.length) placeholder.classList.add("hidden");
      });
    });

    resizeObserver.observe(canvas);
    drawingSurface.resize();
  }
}
