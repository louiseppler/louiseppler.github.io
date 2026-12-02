import { parseNarration, type ParsedInput } from "./nlp-parser";

export type DiagramMode = "commands" | "objects";

export type SemanticViewElements = {
  transcriptInput: HTMLTextAreaElement;
  semanticDiagram: HTMLDivElement;
  diagramEmpty: HTMLDivElement;
  applyNameButton: HTMLButtonElement;
  runActionButton: HTMLButtonElement;
  armRuleButton: HTMLButtonElement;
  mode: DiagramMode;
  autoExecute: boolean;
};

function addDiagramNode(role: string, value: string, kind: "object" | "action"): HTMLDivElement {
  const node = document.createElement("div");
  node.className = `semantic-node ${kind}-node`;
  const roleText = document.createElement("span");
  roleText.className = "semantic-role";
  roleText.textContent = role;
  const valueText = document.createElement("strong");
  valueText.textContent = value;
  node.append(roleText, valueText);
  return node;
}

/** Parse transcript text and render its current meaning in the semantic diagram. */
export function showParsedInput(elements: SemanticViewElements): ParsedInput | null {
  const { transcriptInput, semanticDiagram, diagramEmpty, applyNameButton, runActionButton, armRuleButton, mode, autoExecute } = elements;
  semanticDiagram.querySelectorAll(".parsed-result, .parse-message").forEach((element) => element.remove());
  const text = transcriptInput.value.trim();
  const result = parseNarration(text);
  applyNameButton.hidden = result?.kind !== "name" || mode === "objects" || autoExecute;
  runActionButton.hidden = (result?.kind !== "move" && result?.kind !== "sequence" && result?.kind !== "targetBehavior" && result?.kind !== "behavior" && result?.kind !== "property") || mode === "objects" || autoExecute;
  armRuleButton.hidden = (result?.kind !== "rule" && result?.kind !== "buttonRule") || mode === "objects" || autoExecute;
  armRuleButton.textContent = result?.kind === "buttonRule" ? "Assign button" : "Arm rule";
  if (mode === "objects") return result;
  if (!text) {
    diagramEmpty.hidden = false;
    return null;
  }

  diagramEmpty.hidden = true;
  const resultPanel = document.createElement("div");
  resultPanel.className = "parsed-result";
  if (!result) {
    const message = document.createElement("p");
    message.className = "parse-message";
    message.textContent = "I don’t recognize this command. Try “This is a house”, “The cat follows the butterfly, or “When cat collides with house, cat jumps.”";
    resultPanel.append(message);
  } else if (result.kind === "name") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "NAME OBJECT";
    const row = document.createElement("div");
    row.className = "semantic-flow naming-flow";
    row.append(addDiagramNode("REFERENCE", result.subject, "object"), addDiagramNode("LABEL", result.label, "object"));
    resultPanel.append(heading, row);
  } else if (result.kind === "move") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "MOVE OBJECT TO TARGET";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("ACTION", "moves to", "action"), addDiagramNode("TARGET", result.target, "object"));
    resultPanel.append(heading, row);
  } else if (result.kind === "sequence") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "ACTION SEQUENCE";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("FIRST", result.firstAction, "action"), addDiagramNode("THEN", "runs to", "action"), addDiagramNode("TARGET", result.target, "object"));
    resultPanel.append(heading, row);
  } else if (result.kind === "targetBehavior") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "OBJECT TARGET ACTION";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("ACTION", result.action, "action"), addDiagramNode("TARGET", result.target, "object"));
    resultPanel.append(heading, row);
  } else if (result.kind === "behavior") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "OBJECT ACTION";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("ACTION", result.action, "action"));
    resultPanel.append(heading, row);
  } else if (result.kind === "property") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "OBJECT PROPERTY";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("SPEED", result.property, "action"));
    resultPanel.append(heading, row);
  } else if (result.kind === "buttonRule") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "BUTTON ACTION";
    const row = document.createElement("div");
    row.className = "semantic-flow";
    row.append(addDiagramNode("BUTTON", result.button, "object"), addDiagramNode("PRESSED", "triggers", "action"), addDiagramNode("OBJECT", result.subject, "object"), addDiagramNode("ACTION", result.action, "action"));
    resultPanel.append(heading, row);
  } else if (result.kind === "rule") {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "COLLISION RULE";
    const trigger = document.createElement("div");
    trigger.className = "semantic-flow";
    trigger.append(addDiagramNode("OBJECT", result.triggerSubject, "object"), addDiagramNode("EVENT", "collides with", "action"), addDiagramNode("OBJECT", result.triggerTarget, "object"));
    const effect = document.createElement("div");
    effect.className = "semantic-flow";
    effect.append(addDiagramNode("OBJECT", result.resultSubject, "object"), addDiagramNode("ACTION", result.resultAction, "action"));
    const arrow = document.createElement("span");
    arrow.className = "rule-arrow";
    arrow.textContent = "↓";
    resultPanel.append(heading, trigger, arrow, effect);
  } else {
    const heading = document.createElement("span");
    heading.className = "result-kind";
    heading.textContent = "IF EVENT → THEN ACTION";
    const rule = document.createElement("div");
    rule.className = "semantic-rule";
    const trigger = document.createElement("div");
    trigger.className = "semantic-flow";
    trigger.append(addDiagramNode("OBJECT", result.triggerSubject, "object"), addDiagramNode("EVENT", result.triggerAction, "action"), addDiagramNode("TARGET", result.triggerTarget, "object"));
    const arrow = document.createElement("span");
    arrow.className = "rule-arrow";
    arrow.textContent = "↓";
    const effect = document.createElement("div");
    effect.className = "semantic-flow";
    effect.append(addDiagramNode("OBJECT", result.resultSubject, "object"), addDiagramNode("ACTION", result.resultAction, "action"));
    rule.append(trigger, arrow, effect);
    resultPanel.append(heading, rule);
  }
  const note = document.createElement("p");
  note.className = "parse-note";
  note.textContent = "Preview only · no action has been run";
  resultPanel.append(note);
  semanticDiagram.append(resultPanel);
  return result;
}
