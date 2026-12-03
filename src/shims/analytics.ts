export type EventProps = Record<string, string | number | boolean | null | undefined>;

export function track(event: string, props: EventProps = {}): void {
  if (import.meta.env.DEV) console.debug("[track]", event, props);
}
