// Keyboard + mouse (pointer lock) input. Touch input is written into the same fields by TouchControls.
// Controls only act while `enabled === true` (i.e. screen==='playing' with no puzzle/map overlay).

export class Controls {
  readonly keys = new Set<string>();
  moveX = 0; // -1..1 (left/right) from joystick
  moveY = 0; // -1..1 (back/forward) from joystick, + means forward
  lookX = 0; // accumulated look delta in pixels since last frame
  lookY = 0;
  runHeld = false; // touch run button
  pendingInteract = false;
  pendingFlash = false;
  locked = false;
  enabled = false;
  onLockChange: ((locked: boolean) => void) | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private lockRetryTimer = 0;

  private handleKeyDown = (e: KeyboardEvent) => {
    if (!this.enabled) return;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    if (e.code === 'KeyE') this.pendingInteract = true;
    if (e.code === 'KeyF') this.pendingFlash = true;
  };
  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };
  private handleMouseMove = (e: MouseEvent) => {
    if (!this.enabled) return;
    if (this.locked) {
      this.addLook(e.movementX, e.movementY);
    } else if (this.dragging) {
      const dx = this.lastMouseX ? e.clientX - this.lastMouseX : e.movementX;
      const dy = this.lastMouseY ? e.clientY - this.lastMouseY : e.movementY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.addLook(dx, dy);
    }
  };
  private addLook(dx: number, dy: number): void {
    // Clamp per-event spikes (e.g. first frame after re-lock) so the camera never whips.
    this.lookX += Math.max(-120, Math.min(120, dx));
    this.lookY += Math.max(-120, Math.min(120, dy));
  }
  private handleMouseDown = (e: MouseEvent) => {
    if (!this.enabled) return;
    if (e.button !== 0 && e.button !== 2) return;
    this.dragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    if (!this.locked) this.requestLock();
  };
  private handleMouseUp = () => {
    this.dragging = false;
  };
  private handleBlur = () => {
    this.keys.clear();
    this.dragging = false;
  };
  private handleLockChange = () => {
    const locked = !!this.canvas && document.pointerLockElement === this.canvas;
    this.locked = locked;
    if (!locked) {
      this.dragging = false;
      this.keys.clear();
    }
    this.onLockChange?.(locked);
  };
  private preventMenu = (e: Event) => e.preventDefault();

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('mousemove', this.handleMouseMove);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('pointerlockchange', this.handleLockChange);
    canvas.addEventListener('mousedown', this.handleMouseDown);
    canvas.addEventListener('contextmenu', this.preventMenu);
  }

  detach(): void {
    cancelAnimationFrame(this.lockRetryTimer);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('mousemove', this.handleMouseMove);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('pointerlockchange', this.handleLockChange);
    this.canvas?.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas?.removeEventListener('contextmenu', this.preventMenu);
    this.canvas = null;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.softReset();
      this.dragging = false;
      cancelAnimationFrame(this.lockRetryTimer);
    }
  }

  /** Request pointer lock; fails gracefully (drag-look remains available). */
  requestLock(): void {
    if (!this.enabled) return;
    const c = this.canvas;
    if (!c || typeof c.requestPointerLock !== 'function') return;
    if (document.pointerLockElement === c) return;
    try {
      const p = c.requestPointerLock() as unknown as Promise<void> | undefined;
      if (p && typeof p.catch === 'function') p.catch(() => undefined);
    } catch {
      /* pointer lock unavailable — drag-look fallback stays active */
    }
  }

  /** Re-attempt pointer lock briefly after an overlay closes (browser cooldown workaround). */
  requestLockWithRetry(attempts = 3): void {
    cancelAnimationFrame(this.lockRetryTimer);
    let remaining = attempts;
    const step = () => {
      if (!this.enabled) return;
      if (this.locked || remaining <= 0) return;
      remaining--;
      this.requestLock();
      this.lockRetryTimer = requestAnimationFrame(() => {
        if (this.enabled && !this.locked) this.lockRetryTimer = requestAnimationFrame(step);
      });
    };
    // Wait a beat after any previous exitPointerLock cooldown.
    this.lockRetryTimer = requestAnimationFrame(() => {
      this.lockRetryTimer = requestAnimationFrame(step);
    });
  }

  exitLock(): void {
    cancelAnimationFrame(this.lockRetryTimer);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  /** Clears pressed keys and queued actions (used when a menu or puzzle opens). */
  softReset(): void {
    this.keys.clear();
    this.moveX = 0;
    this.moveY = 0;
    this.runHeld = false;
    this.lookX = 0;
    this.lookY = 0;
    this.pendingInteract = false;
    this.pendingFlash = false;
    this.dragging = false;
  }

  reset(): void {
    this.keys.clear();
    this.moveX = 0;
    this.moveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.runHeld = false;
    this.pendingInteract = false;
    this.pendingFlash = false;
    this.dragging = false;
  }
}
