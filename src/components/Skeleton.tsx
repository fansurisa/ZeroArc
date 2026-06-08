export function Spinner({ size = 20 }: { size?: number }) {
  return (
    <span className="spinner" style={{ width: size, height: size }} aria-label="Loading" />
  );
}

export function Skeleton({ width, height, rounded = true }: { width?: string; height?: string; rounded?: boolean }) {
  return (
    <div
      className="skeleton"
      style={{
        width: width || '100%',
        height: height || '16px',
        borderRadius: rounded ? 'var(--radius-sm)' : '4px',
      }}
    />
  );
}

export function SkeletonLine({ lines = 1, gap = 8 }: { lines?: number; gap?: number }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap }}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? '60%' : '100%'} />
      ))}
    </div>
  );
}
