export interface Stick {
    x: number;
    y: number;
}
export interface PointerState {
    x: number;
    y: number;
    down: boolean;
    pressed: boolean;
}
export interface GamepadState {
    connected: boolean;
    x: number;
    y: number;
    lookX: number;
    lookY: number;
    a: boolean;
    b: boolean;
}
export declare class Input {
    /** `move.x` right (+), `move.y` forward (+). From keys, touch stick and gamepad. */
    readonly move: Stick;
    /** Look deltas since the last fixed step (pixels for mouse/touch, scaled for gamepad). */
    readonly look: Stick;
    /** Mouse wheel delta since the last fixed step. */
    wheel: number;
    /** Mouse position in canvas pixels. */
    readonly pointer: PointerState;
    readonly gamepad: GamepadState;
    private keys;
    private pressedKeys;
    private joy;
    private lookAccum;
    private wheelAccum;
    private mouseDown;
    private touchJoyId;
    private joyOx;
    private joyOy;
    private touchLookId;
    private lookX;
    private lookY;
    private cleanup;
    constructor(canvas: HTMLCanvasElement);
    /** True while the key is held. Use KeyboardEvent code names, e.g. "KeyW", "Space". */
    down(code: string): boolean;
    /** True on the first fixed step after the key went down. */
    pressed(code: string): boolean;
    /** -1, 0 or 1 from two keys (negative key, positive key). */
    axis(negative: string, positive: string): number;
    /** Called by the game at the start of each fixed step. */
    update(dt: number): void;
    /** Called by the game at the end of each fixed step. */
    endStep(): void;
    dispose(): void;
}
