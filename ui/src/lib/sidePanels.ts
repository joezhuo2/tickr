export type Side = "left" | "watch";

export function shownSides(left: boolean, watch: boolean, crowded: boolean, last: Side) {
  const both = crowded && left && watch;
  return { left: left && !(both && last === "watch"), watch: watch && !(both && last === "left") };
}
