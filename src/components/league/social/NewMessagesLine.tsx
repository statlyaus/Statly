/** Where the coach left off, above the first message they had not read. */
export default function NewMessagesLine(): React.JSX.Element {
  return (
    <li className="mt-5 flex items-center gap-3 text-[0.6875rem] font-bold text-primary first:mt-0">
      <span className="h-px flex-1 bg-primary/40" aria-hidden="true" />
      New messages
      <span className="h-px flex-1 bg-primary/40" aria-hidden="true" />
    </li>
  );
}
