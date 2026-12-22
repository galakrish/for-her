import { NextRequest, NextResponse } from "next/server";
import { getTranslationJobResults } from "@/lib/translation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function parseNonNegativeInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await context.params;
  const sp = request.nextUrl.searchParams;

  const data = getTranslationJobResults(jobId, {
    status: sp.get("status") ?? undefined,
    classification: sp.get("classification") ?? undefined,
    query: sp.get("q") ?? undefined,
    offset: parseNonNegativeInt(sp.get("offset"), 0),
    limit: parseNonNegativeInt(sp.get("limit"), 100),
  });

  if (!data) {
    return NextResponse.json(
      { error: `Translation job "${jobId}" was not found.` },
      { status: 404 }
    );
  }

  return NextResponse.json({
    job: data.job,
    pagination: {
      total: data.total,
      offset: data.offset,
      limit: data.limit,
      returned: data.results.length,
      hasMore: data.offset + data.results.length < data.total,
    },
    results: data.results,
  });
}
