export function SuccessCheck({ size = 18, className = "" }: { size?: number; className?: string }) {
  return (
    <svg
      className={`success-check ${className}`.trim()}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle className="success-check-ring" cx="12" cy="12" r="9" />
      <path className="success-check-tick" d="M7.6 12.4l3 3 5.8-6.3" />
    </svg>
  );
}
