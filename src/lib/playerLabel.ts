// >>> PLAYER LABEL FORMATTING
/**
 * Formats a player's display name without duplicating "(You)" when the name
 * is already "You" (case-insensitive).
 */
export function formatPlayerLabel(name: string, isSelf: boolean): string {
  const trimmed = name.trim();
  if (!isSelf) {
    return trimmed;
  }
  if (trimmed.length === 0 || trimmed.toLowerCase() === "you") {
    return "You";
  }
  return `${trimmed} (You)`;
}
