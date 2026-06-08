"use client";

import { X, CornerDownRight } from "lucide-react";

export type ReplyContext = {
  originalMessageId: number;
  originalRole: "assistant";
  selectedText: string;
  selectedTextPreview: string;
  createdAt: number;
};

type ReplyPreviewProps = {
  ctx: ReplyContext;
  onRemove?: () => void;
  onClick?: () => void;
  inline?: boolean; // true = in message bubble; false = above composer
};

export default function ReplyPreview({
  ctx,
  onRemove,
  onClick,
  inline,
}: ReplyPreviewProps) {
  return (
    <div
      className={`reply-preview${inline ? " reply-preview-inline" : ""}`}
      onClick={onClick}
      title={onClick ? "Scroll to original message" : undefined}
    >
      <span className="reply-preview-icon">
        <CornerDownRight size={14} />
      </span>
      <div className="reply-preview-content">
        <span className="reply-preview-label">Replying to AI</span>
        <span className="reply-preview-text">
          {ctx.selectedTextPreview}
        </span>
      </div>
      {onRemove && (
        <button
          className="reply-preview-close"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          aria-label="Remove reply context"
          title="Remove reply context"
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}

/** Build a clean preview string from selected raw text. */
export function buildReplyPreview(raw: string): string {
  let cleaned = raw
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length > 160) {
    cleaned = cleaned.slice(0, 157) + "…";
  }
  return cleaned;
}
