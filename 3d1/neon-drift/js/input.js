// Keyboard + touch input. Produces {steer, throttle, brake, handbrake}. Double-tapping ACCEL emits 'boost'.
export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { left: false, right: false, accel: false, brake: false, hand: false };
    this.handlers = {};
    this.usedTouch = false;
    this.lastTap = 0;
    this._bindKeys();
  }

  on(name, fn) { this.handlers[name] = fn; }
  _emit(name, arg) { this.handlers[name]?.(arg); }

  /** Two presses of the accelerator within 330 ms = boost request. */
  _accelTap() {
    const t = performance.now(), gap = t - this.lastTap;
    if (gap > 40 && gap < 330) { this.lastTap = 0; this._emit('boost'); } else this.lastTap = t;
  }

  _bindKeys() {
    const block = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);
    window.addEventListener('keydown', (e) => {
      if (e.target && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (block.has(e.code)) e.preventDefault();
      if (!this.keys.has(e.code) && !e.repeat) {
        this.keys.add(e.code);
        this._emit('anykey');
        switch (e.code) {
          case 'KeyW': case 'ArrowUp': this._accelTap(); break;
          case 'KeyN': this._emit('boost'); break;
          case 'KeyP': case 'Escape': this._emit('pause'); break;
          case 'KeyR': this._emit('restart'); break;
          case 'KeyC': this._emit('camera'); break;
          case 'KeyM': this._emit('music'); break;
          case 'KeyT': this._emit('recover'); break;
          case 'Enter': this._emit('enter'); break;
          case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5':
            this._emit('cameraSet', Number(e.code.slice(5)) - 1); break;
          default: break;
        }
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseTouch(); });
  }

  releaseTouch() {
    for (const k in this.touch) this.touch[k] = false;
    document.querySelectorAll('[data-ctl].active').forEach((el) => el.classList.remove('active'));
  }

  /** Wire elements with data-ctl="left|right|accel|brake|hand" for multi-touch. */
  bindTouch(root) {
    root.querySelectorAll('[data-ctl]').forEach((el) => {
      const name = el.dataset.ctl;
      const set = (v) => (e) => {
        e.preventDefault();
        const was = this.touch[name];
        this.touch[name] = v;
        el.classList.toggle('active', v);
        if (v && !was) {
          this.usedTouch = true;
          if (name === 'accel') this._accelTap();
          try { navigator.vibrate?.(8); } catch { /* ignore */ }
        }
        if (v && e.pointerId !== undefined) { try { el.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
      };
      el.addEventListener('pointerdown', set(true));
      el.addEventListener('pointerup', set(false));
      el.addEventListener('pointercancel', set(false));
      el.addEventListener('lostpointercapture', set(false));
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    });
  }

  read() {
    const k = this.keys, t = this.touch;
    const left = k.has('KeyA') || k.has('ArrowLeft') || t.left;
    const right = k.has('KeyD') || k.has('ArrowRight') || t.right;
    return {
      steer: (right ? 1 : 0) - (left ? 1 : 0),
      throttle: k.has('KeyW') || k.has('ArrowUp') || t.accel ? 1 : 0,
      brake: k.has('KeyS') || k.has('ArrowDown') || t.brake ? 1 : 0,
      handbrake: k.has('Space') || k.has('ShiftLeft') || k.has('ShiftRight') || t.hand,
    };
  }
}
