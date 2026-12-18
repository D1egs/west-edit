/** The West Edit logo (public/logo.png). */
export default function Logo({ size = 20, className = '' }: { size?: number; className?: string }) {
  return (
    <img src="/logo.png" width={size} height={size} alt="West Edit" draggable={false}
      className={`shrink-0 select-none object-contain ${className}`} />
  );
}
