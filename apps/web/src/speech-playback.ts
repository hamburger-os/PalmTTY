import { nextSpeechChunk } from "./speech-segments.js";

export type ReaderPlaybackState = "idle" | "preparing" | "playing" | "paused" | "completed" | "error";
export interface SpeechOutput {
  speak(text: string, signal: AbortSignal, onPlaying: () => void): Promise<void>;
  pause(): void;
  resume(): void;
  stop(): void;
}

export class ReaderPlayback {
  private generation = 0;
  private controller: AbortController | null = null;
  private output: SpeechOutput | null = null;
  private paused = false;
  private state: ReaderPlaybackState = "idle";

  constructor(
    private readonly onState: (state: ReaderPlaybackState) => void,
    private readonly onPosition: (paragraph: number, offset: number) => void
  ) {}

  get currentState(): ReaderPlaybackState { return this.state; }
  private publish(next: ReaderPlaybackState): void {
    this.state = next;
    this.onState(next);
  }

  stop(): void {
    ++this.generation;
    this.controller?.abort();
    this.controller = null;
    this.output?.stop();
    this.output = null;
    this.paused = false;
    this.publish("idle");
  }

  pause(): void {
    if (!this.output || this.state !== "playing") return;
    this.output.pause();
    this.paused = true;
    this.publish("paused");
  }

  resume(): void {
    if (!this.output || this.state !== "paused") return;
    this.paused = false;
    this.publish("playing");
    this.output.resume();
  }

  async start(
    paragraphs: readonly string[],
    firstParagraph: number,
    output: SpeechOutput,
    segmentLimit: number,
    firstOffset = 0
  ): Promise<void> {
    this.stop();
    const generation = this.generation;
    const controller = new AbortController();
    this.controller = controller;
    this.output = output;
    this.publish("preparing");
    try {
      for (let index = firstParagraph; index < paragraphs.length; index++) {
        const paragraph = paragraphs[index] ?? "";
        let offset = index === firstParagraph ? firstOffset : 0;
        while (offset < paragraph.length) {
          if (controller.signal.aborted || generation !== this.generation) return;
          const chunk = nextSpeechChunk(paragraph, offset, segmentLimit);
          if (!chunk || chunk.nextOffset <= offset) throw new Error("Invalid speech segment");
          offset = chunk.nextOffset;
          if (!chunk.text) continue;
          this.onPosition(index, chunk.startOffset);
          if (!this.paused) this.publish("preparing");
          await output.speak(chunk.text, controller.signal, () => {
            if (controller.signal.aborted || generation !== this.generation) return;
            this.paused = false;
            this.publish("playing");
          });
          if (controller.signal.aborted || generation !== this.generation) return;
        }
      }
      this.publish("completed");
    } catch (error) {
      if (!controller.signal.aborted && generation === this.generation) {
        this.publish("error");
        throw error;
      }
    } finally {
      if (generation === this.generation) {
        this.controller = null;
        this.output?.stop();
        this.output = null;
        this.paused = false;
      }
    }
  }
}

export class BrowserSpeechOutput implements SpeechOutput {
  private active: SpeechSynthesisUtterance | null = null;

  constructor(
    private readonly synth: SpeechSynthesis,
    private readonly voice: SpeechSynthesisVoice,
    private readonly rate: number,
    private readonly pitch: number,
    private readonly volume: number
  ) {}

  speak(text: string, signal: AbortSignal, onPlaying: () => void): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted) { reject(new DOMException("Cancelled", "AbortError")); return; }
      const utterance = new SpeechSynthesisUtterance(text);
      this.active = utterance;
      utterance.voice = this.voice;
      utterance.lang = this.voice.lang;
      utterance.rate = this.rate;
      utterance.pitch = this.pitch;
      utterance.volume = this.volume;
      const cleanup = () => {
        signal.removeEventListener("abort", cancel);
        utterance.onstart = null;
        utterance.onend = null;
        utterance.onerror = null;
        if (this.active === utterance) this.active = null;
      };
      const cancel = () => {
        cleanup();
        this.synth.cancel();
        reject(new DOMException("Cancelled", "AbortError"));
      };
      signal.addEventListener("abort", cancel, { once: true });
      utterance.onstart = () => { onPlaying(); };
      utterance.onend = () => { cleanup(); resolve(); };
      utterance.onerror = (event) => {
        cleanup();
        reject(new Error(event.error || "Speech synthesis failed"));
      };
      this.synth.speak(utterance);
    });
  }

  pause(): void { this.synth.pause(); }
  resume(): void { this.synth.resume(); }
  stop(): void { this.synth.cancel(); this.active = null; }
}
