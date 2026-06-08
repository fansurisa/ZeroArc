import { Skeleton } from "@/components/Skeleton";

export default function ChatLoading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
      {/* Header skeleton */}
      <div
        style={{
          padding: "14px 20px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          gap: "10px",
        }}
      >
        <Skeleton width="24px" height="24px" />
        <Skeleton width="160px" height="14px" />
      </div>

      {/* Messages area skeleton */}
      <div
        style={{
          flex: 1,
          padding: "20px",
          display: "flex",
          flexDirection: "column",
          gap: "28px",
          overflow: "hidden",
        }}
      >
        {/* User message (right-aligned) */}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Skeleton width="55%" height="44px" />
        </div>

        {/* Assistant message block */}
        <div style={{ display: "flex", flexDirection: "column", gap: "9px" }}>
          <Skeleton width="82%" height="13px" />
          <Skeleton width="70%" height="13px" />
          <Skeleton width="45%" height="13px" />
        </div>

        {/* User message */}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <Skeleton width="38%" height="44px" />
        </div>

        {/* Assistant message block */}
        <div style={{ display: "flex", flexDirection: "column", gap: "9px" }}>
          <Skeleton width="75%" height="13px" />
          <Skeleton width="60%" height="13px" />
          <Skeleton width="68%" height="13px" />
          <Skeleton width="35%" height="13px" />
        </div>
      </div>

      {/* Composer skeleton */}
      <div
        style={{
          padding: "12px 16px 18px",
          borderTop: "1px solid var(--border)",
          display: "flex",
          alignItems: "center",
          gap: "10px",
        }}
      >
        <Skeleton width="100%" height="42px" />
        <Skeleton width="36px" height="36px" />
      </div>
    </div>
  );
}
