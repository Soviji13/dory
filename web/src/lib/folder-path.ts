// splitDrivePath separates a Windows drive root (matched against the node's
// reported drives when available) from the remainder of the path so the folder
// picker can switch drives in place.
export function splitDrivePath(
  path: string,
  drives: readonly string[],
): { drive: string; rest: string } | null {
  if (drives.length === 0) return null;
  const match = /^([A-Za-z]):[\\/]*(.*)$/.exec(path);
  if (!match) return { drive: "", rest: path };
  const letter = match[1].toUpperCase();
  const matched = drives.find((d) => d[0]?.toUpperCase() === letter);
  return { drive: matched ?? `${letter}:\\`, rest: match[2] };
}

export function prettyFolderPath(current: string, home?: string): string {
  if (!current) return "~";
  if (!home) return current;
  if (current === home) return "~";
  if (current.startsWith(`${home}/`) || current.startsWith(`${home}\\`)) {
    return `~${current.slice(home.length)}`;
  }
  return current;
}
