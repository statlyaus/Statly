// The current tab is bold. An invisible bold copy (generated content, so not part of the link's
// text or name) holds every label at its bold width, so moving between tabs never shifts the row
// (Apple, Lockups: room to grow).
export function TabText({ text, className }: { text: string; className?: string }) {
  return (
    <span
      data-text={text}
      className={`flex-col after:invisible after:h-0 after:overflow-hidden after:font-bold after:content-[attr(data-text)] ${className ?? 'inline-flex'}`}
    >
      {text}
    </span>
  );
}
