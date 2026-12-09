export function FieldErrorText({
  id,
  message,
  dark = false,
}: {
  id?: string;
  message?: string;
  dark?: boolean;
}) {
  if (!message) return null;
  return (
    <p
      id={id}
      role="alert"
      className={`mt-1 text-[11px] font-medium ${
        dark ? "text-rose-300" : "text-rose-600"
      }`}
    >
      {message}
    </p>
  );
}
