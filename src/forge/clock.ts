// The business clock: "now" for reconcile passes, folds, updates and the view. Tests replace it to replay a timeline.
// Lock leases always use the wall clock (Date.now), never this.
let source: () => number = () => Date.now();

export const now = (): number => source();

export function setClock(f: () => number): void {
  source = f;
}

export function resetClock(): void {
  source = () => Date.now();
}
