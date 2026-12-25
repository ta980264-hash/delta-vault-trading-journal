export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`vault-skeleton ${className}`.trim()} aria-hidden="true" />;
}
