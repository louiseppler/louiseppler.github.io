type RecognitionAlternative = { transcript: string };
type RecognitionResult = ArrayLike<RecognitionAlternative> & { isFinal: boolean };
type RecognitionResultEvent = Event & { resultIndex: number; results: ArrayLike<RecognitionResult> };

type RecognitionEngine = EventTarget & {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start(): void;
  stop(): void;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: Event & { error: string }) => void) | null;
};

type SpeechWindow = Window & {
  SpeechRecognition?: new () => RecognitionEngine;
  webkitSpeechRecognition?: new () => RecognitionEngine;
};

/** Browser microphone recognition, kept separate from the drawing and command UI. */
export class BrowserDictation {
  private engine: RecognitionEngine | null = null;
  private listening = false;
  private RecognitionConstructor: (new () => RecognitionEngine) | null = null;
  private restartTimer: number | null = null;
  private silenceTimer: number | null = null;
  private nextResultIndex = 0;
  private finalText = "";
  private interimText = "";

  constructor(
    private readonly onTranscript: (text: string) => void,
    private readonly onSilence: (text: string) => void,
    private readonly onStatus: (status: string) => void,
  ) {}

  start(): boolean {
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      this.onStatus("Speech recognition is unavailable here. Try a recent version of Chrome.");
      return false;
    }

    this.RecognitionConstructor = Recognition;
    this.listening = true;
    this.connect(Recognition);
    return true;
  }

  stop(): void {
    this.listening = false;
    if (this.restartTimer !== null) window.clearTimeout(this.restartTimer);
    if (this.silenceTimer !== null) window.clearTimeout(this.silenceTimer);
    this.restartTimer = null;
    this.silenceTimer = null;
    this.engine?.stop();
    this.engine = null;
    this.RecognitionConstructor = null;
    this.clearBuffers();
    this.onStatus("Dictation stopped.");
  }

  pause(): void {
    this.listening = false;
    if (this.restartTimer !== null) window.clearTimeout(this.restartTimer);
    if (this.silenceTimer !== null) window.clearTimeout(this.silenceTimer);
    this.restartTimer = null;
    this.silenceTimer = null;
    this.engine?.stop();
    this.engine = null;
    this.clearBuffers();
    this.onStatus("Microphone muted.");
  }

  resume(): boolean {
    if (!this.RecognitionConstructor) return false;
    this.listening = true;
    this.connect(this.RecognitionConstructor);
    return true;
  }

  clearCurrentUtterance(): void {
    if (this.silenceTimer !== null) window.clearTimeout(this.silenceTimer);
    this.silenceTimer = null;
    this.clearBuffers();
    this.nextResultIndex = this.engineResultCount();
  }

  private clearBuffers(): void {
    this.finalText = "";
    this.interimText = "";
  }

  private connect(Recognition: new () => RecognitionEngine): void {
    if (!this.listening) return;
    const engine = new Recognition();
    this.engine = engine;
    this.nextResultIndex = 0;
    engine.continuous = true;
    engine.interimResults = true;
    engine.lang = document.documentElement.lang || "en-US";

    engine.onresult = (event) => {
      for (let index = this.nextResultIndex; index < event.results.length; index++) {
        const result = event.results[index];
        if (!result) continue;
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          this.finalText += `${transcript} `;
          this.nextResultIndex = index + 1;
          this.interimText = "";
        } else {
          this.interimText = transcript;
        }
      }

      const currentText = `${this.finalText}${this.interimText}`.trim();
      this.onTranscript(currentText);
      if (this.silenceTimer !== null) window.clearTimeout(this.silenceTimer);
      this.silenceTimer = window.setTimeout(() => this.finishUtterance(), 250);
      this.onStatus("Browser listening · pause briefly to apply a command.");
    };

    engine.onerror = (event) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        this.listening = false;
        this.onStatus("Microphone access was denied. Check browser permissions.");
      } else if (event.error !== "no-speech" && event.error !== "aborted") {
        this.onStatus(`Speech recognition error: ${event.error}.`);
      }
    };

    engine.onend = () => {
      if (!this.listening) return;
      this.restartTimer = window.setTimeout(() => this.connect(Recognition), 250);
    };

    try {
      engine.start();
      this.onStatus("Browser listening · audio processing depends on browser settings.");
    } catch {
      this.onStatus("Could not start speech recognition. Try switching to Write and back to Dictate.");
    }
  }

  private finishUtterance(): void {
    this.silenceTimer = null;
    const text = `${this.finalText}${this.interimText}`.trim();
    if (!text) return;
    this.onSilence(text);
    this.finalText = "";
    this.interimText = "";
    this.nextResultIndex = this.engineResultCount();
  }

  private engineResultCount(): number {
    // The event result list is cumulative for a continuous recognition session.
    return this.nextResultIndex;
  }
}
