declare module "./taketurn-endpoint.js" {
  export function connectTakeTurn(config: Record<string, unknown>): void;
}

declare module "./taketurn-helpers.js" {
  export interface TapeController {
    act: (name: string, ...args: unknown[]) => void;
    tick: () => void;
    reset: (args?: { seed?: number; level?: number }, playing?: unknown) => void;
    state: () => Record<string, unknown>;
    tools: Record<string, unknown>;
  }
  export function recordTape(config: {
    version?: string;
    stepsPerSecond?: number;
    start: (seed: number, level: number) => void;
    input: (name: string, ...args: unknown[]) => void;
    step: () => void;
    state: () => Record<string, unknown>;
    levels?: boolean;
  }): TapeController;
}
