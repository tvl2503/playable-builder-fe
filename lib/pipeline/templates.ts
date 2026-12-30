import { TEMPLATES } from "./templates.generated";

export function template(key: string): string {
  return TEMPLATES[key] ?? "";
}
