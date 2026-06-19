import { NextRequest, NextResponse } from "next/server";
import { applyCleanupActions, type CleanupApplyAction } from "@/lib/memory";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/memory/cleanup/apply
 *
 * Accepts confirmed cleanup actions from the UI and applies them safely.
 * This is the ONLY route that modifies the database for cleanup.
 *
 * Body:
 *   { actions: CleanupApplyAction[] }
 *
 * Returns:
 *   CleanupApplyResult (applied, merged, archived, errors)
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { actions } = body;

    if (!actions || !Array.isArray(actions) || actions.length === 0) {
      return NextResponse.json(
        { error: "Missing or empty 'actions' array" },
        { status: 400 },
      );
    }

    // Validate each action has required fields
    for (const action of actions) {
      if (!action.suggestionId || !action.action || !action.memoryIds?.length) {
        return NextResponse.json(
          {
            error: `Invalid action: missing suggestionId, action, or memoryIds`,
            action,
          },
          { status: 400 },
        );
      }
      if (action.action !== "merge" && action.action !== "archive") {
        return NextResponse.json(
          { error: `Invalid action type: ${action.action}`, action },
          { status: 400 },
        );
      }
    }

    const result = applyCleanupActions(actions as CleanupApplyAction[]);
    return NextResponse.json(result);
  } catch (e: any) {
    return NextResponse.json(
      { error: e?.message || "Apply failed" },
      { status: 500 },
    );
  }
}
