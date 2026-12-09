// Keyboard / mouse / touch input collected into one mutable object.
export const input = {
  f: 0, b: 0, l: 0, r: 0, sprint: false, crouch: false,
  joyX: 0, joyY: 0, // mobile joystick (-1..1)
  lookDX: 0, lookDY: 0, // accumulated look delta (pixels)
  interactHeld: false,
};

export type Action = 'interact' | 'interactUp' | 'flashlight' | 'crouch' | 'q' | 'r' | 'f' | 'emote' | 'item1' | 'item2' | 'item3';
type Listener = (a: Action) => void;
const listeners = new Set<Listener>();
export const onAction = (l: Listener) => { listeners.add(l); return () => listeners.delete(l); };
export const fire = (a: Action) => listeners.forEach((l) => l(a));

export function resetInput() { Object.assign(input, { f: 0, b: 0, l: 0, r: 0, sprint: false, joyX: 0, joyY: 0, lookDX: 0, lookDY: 0, interactHeld: false }); }
