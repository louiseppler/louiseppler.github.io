import nlp from "compromise";

export type ParsedInput =
  | { kind: "name"; subject: string; label: string; sentence: string }
  | { kind: "move"; subject: string; target: string; sentence: string }
  | { kind: "sequence"; subject: string; firstAction: BehaviorAction; target: string; sentence: string }
  | { kind: "targetBehavior"; subject: string; target: string; action: "follow" | "flee"; sentence: string }
  | { kind: "property"; subject: string; property: "slow" | "fast"; sentence: string }
  | { kind: "behavior"; subject: string; action: BehaviorAction | "stop"; sentence: string }
  | { kind: "rule"; triggerSubject: string; triggerAction: string; triggerTarget: string; resultSubject: string; resultAction: BehaviorAction; sentence: string }
  | { kind: "buttonRule"; button: string; subject: string; action: BehaviorAction; sentence: string };

export type BehaviorAction = "jump" | "rotate" | "turn around" | "move up" | "move down" | "move left" | "move right";

type Token = { text: string; lower: string; tags: string[]; index: number; commaAfter: boolean };
type VerbInfo = { index: number; lemma: string };
type ActionVerb = BehaviorAction;

// Words that Compromise can read as nouns in some contexts are tagged as verbs
// here so the application grammar can reliably identify the supported actions.
const commandLexicon: Record<string, string> = {
  move: "Verb", moves: "Verb", moved: "Verb", moving: "Verb",
  jump: "Verb", jumps: "Verb", jumped: "Verb", jumping: "Verb",
  hop: "Verb", hops: "Verb", hopped: "Verb", hopping: "Verb",
  bounce: "Verb", bounces: "Verb", bounced: "Verb", bouncing: "Verb",
  collide: "Verb", collides: "Verb", collided: "Verb", colliding: "Verb",
  rotate: "Verb", rotates: "Verb", rotated: "Verb", rotating: "Verb",
  spin: "Verb", spins: "Verb", spun: "Verb", spinning: "Verb",
  reflect: "Verb", reflects: "Verb", reflected: "Verb", reflecting: "Verb",
  turn: "Verb", turns: "Verb", turned: "Verb", turning: "Verb",
  slow: "Adjective", fast: "Adjective",
  run: "Verb", runs: "Verb", ran: "Verb", running: "Verb",
  go: "Verb", goes: "Verb", went: "Verb", going: "Verb",
  walk: "Verb", walks: "Verb", walked: "Verb", walking: "Verb",
  follow: "Verb", follows: "Verb", followed: "Verb", following: "Verb",
  flee: "Verb", flees: "Verb", fled: "Verb", fleeing: "Verb",
  stop: "Verb", stops: "Verb", stopped: "Verb", stopping: "Verb",
};
const supportedVerbLemmas = new Set(["be", "move", "jump", "hop", "bounce", "collide", "rotate", "spin", "reflect", "turn", "run", "go", "walk", "follow", "flee", "stop"]);

function analyze(sentence: string): { tokens: Token[]; verbs: VerbInfo[] } {
  const doc = nlp(sentence, commandLexicon);
  const termGroups = doc.terms().json() as Array<{ terms?: Array<{ text?: string; tags?: string[]; index?: number[]; post?: string }> }>;
  const tokens: Token[] = [];
  termGroups.forEach((group) => {
    group.terms?.forEach((term) => {
      const index = term.index?.[1] ?? tokens.length;
      const text = (term.text ?? "").trim();
      if (!text) return;
      tokens.push({ text, lower: text.toLocaleLowerCase(), tags: term.tags ?? [], index, commaAfter: (term.post ?? "").includes(",") });
    });
  });

  // Compromise sometimes combines adjacent verb-looking words into a single
  // verb phrase (for example, “wind collides”). Lemmatize each token so the
  // supported command verb is still found at its own position.
  const verbs: VerbInfo[] = tokens.flatMap((token) => {
    const tokenDoc = nlp(token.text, commandLexicon);
    const tokenVerbs = tokenDoc.verbs().json() as Array<{ verb?: { infinitive?: string } }>;
    const lemma = tokenVerbs[0]?.verb?.infinitive?.toLocaleLowerCase();
    return lemma && supportedVerbLemmas.has(lemma) ? [{ index: token.index, lemma }] : [];
  });
  return { tokens, verbs };
}

function cleanPhrase(tokens: Token[]): string {
  const words = [...tokens];
  while (words.length && ["the", "a", "an"].includes(words[0]!.lower)) words.shift();
  return words.map((token) => token.text).join(" ").replace(/[,!?;:.]+$/g, "").trim();
}

const conversationalFillers = new Set(["and", "so", "then", "now", "okay", "ok", "well", "like", "for", "example", "here", "there"]);

function cleanSubject(tokens: Token[]): string {
  const subject = [...tokens];
  while (subject.length && (conversationalFillers.has(subject[0]!.lower) || ["the", "a", "an"].includes(subject[0]!.lower))) subject.shift();
  return cleanPhrase(subject);
}

function cleanCommandTail(tokens: Token[]): string {
  const tail = [...tokens];
  const clauseBreak = tail.findIndex((token) => ["and", "so", "because", "while", "then", "but"].includes(token.lower));
  return cleanPhrase(clauseBreak >= 0 ? tail.slice(0, clauseBreak) : tail);
}

function parseNamingPhrase(tokens: Token[], verbs: VerbInfo[], sentence: string): ParsedInput | null {
  // Look for a local demonstrative + copula phrase anywhere in the utterance.
  // This handles conversational lead-ins (“...and they can see this is a
  // house”) and dictation inserting small fillers (“this here is a cat”).
  const copulas = verbs.filter((verb) => verb.lemma === "be").sort((a, b) => b.index - a.index);
  for (const copula of copulas) {
    const copulaPosition = tokens.findIndex((token) => token.index === copula.index);
    const preceding = tokens.slice(Math.max(0, copulaPosition - 4), copulaPosition);
    const demonstrative = [...preceding].reverse().find((token) => ["this", "that", "these", "those"].includes(token.lower));
    if (!demonstrative) continue;
    // The words between “this” and “is” should only be light spoken fillers.
    const between = tokens.filter((token) => token.index > demonstrative.index && token.index < copula.index);
    if (between.some((token) => !["here", "right", "just"].includes(token.lower))) continue;
    const label = cleanCommandTail(tokens.filter((token) => token.index > copula.index));
    if (label) return { kind: "name", subject: demonstrative.lower, label, sentence };
  }
  return null;
}

function findVerb(verbs: VerbInfo[], tokens: Token[], lemma: string, after = -1): Token | undefined {
  const match = verbs.find((verb) => verb.lemma === lemma && verb.index > after);
  return match ? tokens.find((token) => token.index === match.index) : undefined;
}

function getAction(verbs: VerbInfo[], tokens: Token[], beforeIndex: number): { action: ActionVerb; verb: Token } | null {
  const candidates = verbs
    .filter((verb) => verb.index < beforeIndex && ["jump", "hop", "bounce", "rotate", "spin", "reflect", "turn", "move"].includes(verb.lemma))
    .sort((left, right) => right.index - left.index);
  const candidate = candidates[0];
  if (!candidate) return null;
  const verb = tokens.find((token) => token.index === candidate.index);
  if (!verb) return null;
  if (candidate.lemma === "turn") {
    const next = tokens.find((token) => token.index > verb.index);
    if (next?.lower === "around") return { action: "turn around", verb };
  }
  if (candidate.lemma === "move") {
    const next = tokens.find((token) => token.index > verb.index);
    if (next && ["up", "down", "left", "right"].includes(next.lower)) return { action: `move ${next.lower}` as ActionVerb, verb };
  }
  if (["jump", "hop", "bounce"].includes(candidate.lemma)) return { action: "jump", verb };
  if (candidate.lemma === "rotate" || candidate.lemma === "spin") return { action: "rotate", verb };
  if (candidate.lemma === "reflect") return { action: "turn around", verb };
  return null;
}

function sameWords(first: Token[], second: Token[]): boolean {
  return cleanPhrase(first).toLocaleLowerCase() === cleanPhrase(second).toLocaleLowerCase();
}

function parseCollisionRule(tokens: Token[], verbs: VerbInfo[], sentence: string): ParsedInput | null {
  if (tokens[0]?.lower !== "when") return null;
  const collide = findVerb(verbs, tokens, "collide", tokens[0]!.index);
  if (!collide) return null;
  const withToken = tokens.find((token) => token.index > collide.index && token.lower === "with");
  if (!withToken) return null;
  const actionMatch = getAction(verbs, tokens, Number.POSITIVE_INFINITY);
  if (!actionMatch) return null;
  const actionIndex = actionMatch.verb.index;
  const subject = tokens.filter((token) => token.index > tokens[0]!.index && token.index < collide.index);
  const comma = tokens.find((token) => token.index > withToken.index && token.commaAfter);
  let target: Token[];
  let resultSubject: Token[];

  if (comma && comma.index < actionIndex) {
    target = tokens.filter((token) => token.index > withToken.index && token.index <= comma.index);
    resultSubject = tokens.filter((token) => token.index > comma.index && token.index < actionIndex);
  } else {
    const between = tokens.filter((token) => token.index > withToken.index && token.index < actionIndex);
    let inferredBoundary = -1;
    for (let boundary = 1; boundary < between.length; boundary++) {
      const possibleTarget = between.slice(0, boundary);
      const possibleActor = between.slice(boundary);
      if (sameWords(possibleActor, subject) || sameWords(possibleActor, possibleTarget)) {
        inferredBoundary = boundary;
        target = possibleTarget;
        resultSubject = sameWords(possibleActor, subject) ? subject : possibleTarget;
        break;
      }
    }
    if (inferredBoundary < 0 || !target! || !resultSubject!) return null;
  }

  const triggerSubject = cleanPhrase(subject);
  const triggerTarget = cleanPhrase(target);
  const actor = cleanPhrase(resultSubject);
  if (!triggerSubject || !triggerTarget || !actor) return null;
  return { kind: "rule", triggerSubject, triggerAction: "collides with", triggerTarget, resultSubject: actor, resultAction: actionMatch.action, sentence };
}

/** Compromise supplies tokenization, part-of-speech tags, and verb lemmas. The
 * app then maps those linguistic parts into its small, explicit command set. */
export function parseNarration(input: string): ParsedInput | null {
  const sentence = input.trim().replace(/[.!?]+$/, "").trim();
  if (!sentence) return null;
  const { tokens, verbs } = analyze(sentence);
  if (!tokens.length) return null;

  const naming = parseNamingPhrase(tokens, verbs, sentence);
  if (naming) return naming;

  const copula = verbs.find((verb) => verb.lemma === "be");
  if (copula) {
    const subject = cleanSubject(tokens.filter((token) => token.index < copula.index));
    const property = cleanPhrase(tokens.filter((token) => token.index > copula.index)).toLocaleLowerCase();
    if (subject && (property === "slow" || property === "fast")) {
      return { kind: "property", subject, property, sentence };
    }
  }

  const collisionRule = parseCollisionRule(tokens, verbs, sentence);
  if (collisionRule) return collisionRule;

  if (tokens[0]?.lower === "when" || tokens[0]?.lower === "if") {
    const pressed = tokens.find((token) => token.lower === "pressed");
    const action = getAction(verbs, tokens, Number.POSITIVE_INFINITY);
    // Punctuation belongs to the preceding term in Compromise, so the comma
    // is recorded on “pressed” rather than emitted as its own token.
    if (pressed?.commaAfter && action && action.verb.index > pressed.index) {
      const buttonTokens = tokens
        .filter((token) => token.index > tokens[0]!.index && token.index < pressed.index)
        .filter((token) => !["is", "are", "was", "were", "being", "been"].includes(token.lower));
      const button = cleanSubject(buttonTokens);
      const subject = cleanSubject(tokens.filter((token) => token.index > pressed.index && token.index < action.verb.index));
      if (button && subject) return { kind: "buttonRule", button, subject, action: action.action, sentence };
    }
  }

  // Support the common two-step sketch command: “the dog jumps, then runs to
  // the ball”. Keep this intentionally narrow so unrelated clauses are not
  // silently interpreted as a sequence.
  const firstAction = getAction(verbs, tokens, Number.POSITIVE_INFINITY);
  const firstActionVerb = firstAction && verbs.find((verb) => verb.index === firstAction.verb.index);
  const nextMovement = verbs.find((verb) => firstActionVerb && verb.index > firstActionVerb.index && ["move", "run", "go", "walk"].includes(verb.lemma));
  const thenToken = firstActionVerb && nextMovement && tokens.find((token) => token.lower === "then" && token.index > firstActionVerb.index && token.index < nextMovement.index);
  if (firstAction && firstActionVerb && nextMovement && thenToken && firstAction.action === "jump") {
    const subject = cleanSubject(tokens.filter((token) => token.index < firstActionVerb.index));
    const toToken = tokens.find((token) => token.index > nextMovement.index && token.lower === "to");
    const target = toToken ? cleanCommandTail(tokens.filter((token) => token.index > toToken.index)) : "";
    if (subject && target) return { kind: "sequence", subject, firstAction: firstAction.action, target, sentence };
  }

  const moveVerb = verbs.find((verb) => ["move", "run", "go", "walk"].includes(verb.lemma));
  if (moveVerb) {
    const subjectTokens = tokens.filter((token) => token.index < moveVerb.index);
    const toToken = tokens.find((token) => token.index > moveVerb.index && token.lower === "to");
    const targetTokens = toToken ? tokens.filter((token) => token.index > toToken.index) : [];
    const subject = cleanSubject(subjectTokens);
    const target = cleanCommandTail(targetTokens);
    if (subject && target) return { kind: "move", subject, target, sentence };
  }

  const targetVerb = verbs.find((verb) => ["follow", "flee"].includes(verb.lemma));
  if (targetVerb) {
    const subject = cleanSubject(tokens.filter((token) => token.index < targetVerb.index));
    let targetTokens = tokens.filter((token) => token.index > targetVerb.index);
    if (targetVerb.lemma === "flee" && targetTokens[0]?.lower === "from") targetTokens = targetTokens.slice(1);
    const target = cleanCommandTail(targetTokens);
    if (subject && target) return { kind: "targetBehavior", subject, target, action: targetVerb.lemma as "follow" | "flee", sentence };
  }

  const stopVerb = findVerb(verbs, tokens, "stop");
  if (stopVerb) {
    const subject = cleanSubject(tokens.filter((token) => token.index < stopVerb.index));
    if (subject) return { kind: "behavior", subject, action: "stop", sentence };
  }

  const actionMatch = getAction(verbs, tokens, Number.POSITIVE_INFINITY);
  if (actionMatch) {
    const subject = cleanSubject(tokens.filter((token) => token.index < actionMatch.verb.index));
    if (subject) return { kind: "behavior", subject, action: actionMatch.action, sentence };
  }
  return null;
}
