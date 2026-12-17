// Keyboard, mouse, touch and gamepad input.
// `move` and `look` are simple -1..1 / delta values, ready for game code.

import { clamp } from './math';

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

const DEADZONE = 0.15;
const TOUCH_STICK_RADIUS = 56;

function dead(v: number): number {
  return Math.abs(v) < DEADZONE ? 0 : (v - Math.sign(v) * DEADZONE) / (1 - DEADZONE);
}

export class Input {
  /** `move.x` right (+), `move.y` forward (+). From keys, touch stick and gamepad. */
  readonly move: Stick = { x: 0, y: 0 };
  /** Look deltas since the last fixed step (pixels for mouse/touch, scaled for gamepad). */
  readonly look: Stick = { x: 0, y: 0 };
  /** Mouse wheel delta since the last fixed step. */
  wheel = 0;
  /** Mouse position in canvas pixels. */
  readonly pointer: PointerState = { x: 0, y: 0, down: false, pressed: false };
  readonly gamepad: GamepadState = { connected: false, x: 0, y: 0, lookX: 0, lookY: 0, a: false, b: false };

  private keys = new Set<string>();
  private pressedKeys = new Set<string>();
  private joy: Stick = { x: 0, y: 0 };
  private lookAccum: Stick = { x: 0, y: 0 };
  private wheelAccum = 0;
  private mouseDown = false;
  private touchJoyId = -1;
  private joyOx = 0;
  private joyOy = 0;
  private touchLookId = -1;
  private lookX = 0;
  private lookY = 0;
  private cleanup: (() => void)[] = [];

  constructor(canvas: HTMLCanvasElement) {
    canvas.style.touchAction = 'none';
    const on = <K extends keyof HTMLElementEventMap>(
      target: EventTarget,
      type: K | string,
      fn: (e: never) => void,
      opts?: AddEventListenerOptions,
    ): void => {
      target.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };

    on(window, 'keydown', (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
      if (!e.repeat) {
        this.pressedKeys.add(e.code);
        this.keys.add(e.code);
      }
    });
    on(window, 'keyup', (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    });
    on(window, 'blur', () => {
      this.keys.clear();
      this.mouseDown = false;
      this.pointer.down = false;
      this.joy.x = 0;
      this.joy.y = 0;
    });

    const local = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    on(canvas, 'pointerdown', (e: PointerEvent) => {
      const [x, y] = local(e);
      this.pointer.x = x;
      this.pointer.y = y;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      if (e.pointerType === 'touch') {
        const r = canvas.getBoundingClientRect();
        if (x < r.width * 0.45) {
          this.touchJoyId = e.pointerId;
          this.joyOx = x;
          this.joyOy = y;
        } else {
          this.touchLookId = e.pointerId;
          this.lookX = x;
          this.lookY = y;
        }
      } else {
        this.mouseDown = true;
        this.pointer.down = true;
        this.pointer.pressed = true;
      }
    });

    on(canvas, 'pointermove', (e: PointerEvent) => {
      const [x, y] = local(e);
      this.pointer.x = x;
      this.pointer.y = y;
      if (e.pointerType === 'touch') {
        if (e.pointerId === this.touchJoyId) {
          this.joy.x = clamp((x - this.joyOx) / TOUCH_STICK_RADIUS, -1, 1);
          this.joy.y = clamp(-(y - this.joyOy) / TOUCH_STICK_RADIUS, -1, 1);
        } else if (e.pointerId === this.touchLookId) {
          this.lookAccum.x += (x - this.lookX) * 1.4;
          this.lookAccum.y += (y - this.lookY) * 1.4;
          this.lookX = x;
          this.lookY = y;
        }
      } else if (this.mouseDown) {
        this.lookAccum.x += e.movementX;
        this.lookAccum.y += e.movementY;
      }
    });

    const endPointer = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') {
        if (e.pointerId === this.touchJoyId) {
          this.touchJoyId = -1;
          this.joy.x = 0;
          this.joy.y = 0;
        } else if (e.pointerId === this.touchLookId) {
          this.touchLookId = -1;
        }
      } else {
        this.mouseDown = false;
        this.pointer.down = false;
      }
    };
    on(canvas, 'pointerup', endPointer);
    on(canvas, 'pointercancel', endPointer);
    on(canvas, 'contextmenu', (e: Event) => e.preventDefault());
    on(canvas, 'wheel', (e: WheelEvent) => {
      e.preventDefault();
      this.wheelAccum += e.deltaY;
    }, { passive: false });
  }

  /** True while the key is held. Use KeyboardEvent code names, e.g. "KeyW", "Space". */
  down(code: string): boolean {
    return this.keys.has(code);
  }

  /** True on the first fixed step after the key went down. */
  pressed(code: string): boolean {
    return this.pressedKeys.has(code);
  }

  /** -1, 0 or 1 from two keys (negative key, positive key). */
  axis(negative: string, positive: string): number {
    return (this.down(positive) ? 1 : 0) - (this.down(negative) ? 1 : 0);
  }

  /** Called by the game at the start of each fixed step. */
  update(dt: number): void {
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads ? Array.from(pads).find((p) => p && p.connected) : undefined;
    if (pad) {
      this.gamepad.connected = true;
      this.gamepad.x = dead(pad.axes[0] ?? 0);
      this.gamepad.y = -dead(pad.axes[1] ?? 0);
      this.gamepad.lookX = dead(pad.axes[2] ?? 0);
      this.gamepad.lookY = dead(pad.axes[3] ?? 0);
      this.gamepad.a = !!pad.buttons[0]?.pressed;
      this.gamepad.b = !!pad.buttons[1]?.pressed;
    } else {
      this.gamepad.connected = false;
      this.gamepad.x = this.gamepad.y = 0;
      this.gamepad.lookX = this.gamepad.lookY = 0;
      this.gamepad.a = this.gamepad.b = false;
    }

    const kx = (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0);
    const ky = (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0) - (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0);
    this.move.x = clamp(kx + this.joy.x + this.gamepad.x, -1, 1);
    this.move.y = clamp(ky + this.joy.y + this.gamepad.y, -1, 1);

    this.look.x = this.lookAccum.x + this.gamepad.lookX * dt * 700;
    this.look.y = this.lookAccum.y + this.gamepad.lookY * dt * 700;
    this.wheel = this.wheelAccum;
  }

  /** Called by the game at the end of each fixed step. */
  endStep(): void {
    this.lookAccum.x = 0;
    this.lookAccum.y = 0;
    this.wheelAccum = 0;
    this.pressedKeys.clear();
    this.pointer.pressed = false;
  }

  dispose(): void {
    for (const fn of this.cleanup) fn();
    this.cleanup = [];
  }
}
