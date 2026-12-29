/** Both weeks have seven equal columns. Move only the tint, leaving the labels and hit areas fixed. */
export function DayHighlight({ index }: { index: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-y-0 left-0 w-1/7 rounded-12 bg-fill-accent-quiet transition-transform dur-screen ease-inout"
      style={{ transform: `translateX(${100 * index}%)` }}
    />
  );
}
