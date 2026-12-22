import { NextRequest, NextResponse } from "next/server";
import { getTranslationJobSummary } from "@/lib/translation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const summary = getTranslationJobSummary(jobId);

  if (!summary) {
    return NextResponse.json(
      { error: `Translation job "${jobId}" was not found.` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    job: summary,
    links: {
      status: `/api/translate/jobs/${jobId}`,
      results: `/api/translate/jobs/${jobId}/results`,
    },
  });
}
