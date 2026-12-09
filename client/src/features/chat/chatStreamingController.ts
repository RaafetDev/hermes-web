import type { StreamingBuffer } from "./streamingBuffer";

/**
 * Owns the three throttled stream channels and mirrors Android's
 * ChatStreamingController transition contract. ChatView remains responsible
 * for projecting the resulting text into Vue state and transcript rows.
 */
export class ChatStreamingController {
  constructor(
    private readonly tokens: StreamingBuffer,
    private readonly thinking: StreamingBuffer,
    private readonly reasoning: StreamingBuffer,
    private readonly resetProjection: () => void = () => undefined
  ) {}

  /** Flush reasoning before tokens when a reducer transition must seal current text. */
  flushPendingTransition(): void {
    this.reasoning.flushPending();
    this.tokens.flushPending();
  }

  /** Drop all buffered channels without changing the already projected stream row. */
  clearStreamingBuffers(): void {
    this.tokens.clear();
    this.thinking.clear();
    this.reasoning.clear();
  }

  /** Reset the streaming channels and the controller-owned reasoning projection. */
  resetStreaming(): void {
    this.reasoning.flushPending();
    this.clearStreamingBuffers();
    this.resetProjection();
  }

  /** A new assistant message begins with clean stream buffers. */
  beginStreamingMessage(): void {
    this.resetStreaming();
  }
}
