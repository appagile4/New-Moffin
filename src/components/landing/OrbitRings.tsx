export function FourPointStar({
  size = 14,
  color = "#2CD6EA",
  className = "",
}: {
  size?: number;
  color?: string;
  className?: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M12 1.5C12.7 7.6 16.4 11.3 22.5 12C16.4 12.7 12.7 16.4 12 22.5C11.3 16.4 7.6 12.7 1.5 12C7.6 11.3 11.3 7.6 12 1.5Z"
        fill={color}
      />
    </svg>
  );
}

export function OrbitRings({
  stroke = "rgba(59, 40, 255, 0.22)",
  className = "",
}: {
  stroke?: string;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 420 420"
      fill="none"
      className={`pointer-events-none select-none ${className}`}
      aria-hidden="true"
    >
      <circle cx="210" cy="210" r="88" stroke={stroke} strokeWidth="1" />
      <circle cx="210" cy="210" r="142" stroke={stroke} strokeWidth="1" />
      <circle cx="210" cy="210" r="198" stroke={stroke} strokeWidth="1" />
    </svg>
  );
}
