export * from "./types";
export * from "./normalize";
export * from "./classify";
export * from "./embedding";
export function fuse(lists: number[][], k = 60) {
  const scores = new Map<number, number>();
  for (const list of lists)
    list.forEach((id, i) =>
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + i + 1)),
    );
  return [...scores.keys()].sort((a, b) => scores.get(b)! - scores.get(a)!);
}
