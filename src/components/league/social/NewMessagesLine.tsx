/** Where the coach left off, above the first message they had not read. */
export default function NewMessagesLine(): React.JSX.Element {
  return (
    <li className="mt-4 flex items-center gap-3 text-xs font-bold text-primary first:mt-0">
      <span className="h-px flex-1 bg-primary" aria-hidden="true" />
      New messages
      <span className="h-px flex-1 bg-primary" aria-hidden="true" />
    </li>
  );
}
