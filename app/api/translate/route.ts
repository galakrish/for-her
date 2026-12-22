import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_TRANSLATION_MODE,
  SUPPORTED_TRANSLATION_MODES,
  type TranslationMode,
} from "@/lib/language";
import {
  createAndStartTranslationJob,
  getProviderConfigurationSummaries,
} from "@/lib/translation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT_LENGTH = 2000;
const MAX_TARGET_CODES = 500;

interface TranslatePayload {
  text?: unknown;
  sourceLanguage?: unknown;
  mode?: unknown;
  targetLanguages?: unknown;
  providerIds?: unknown;
  skipCache?: unknown;
}

export async function POST(request: NextRequest) {
  let body: TranslatePayload;
  try {
    body = (await request.json()) as TranslatePayload;
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  if (typeof body.text !== "string" || body.text.trim().length === 0) {
    return NextResponse.json(
      { error: "Field 'text' is required and must be a non-empty string." },
      { status: 400 }
    );
  }
  if (body.text.length > MAX_TEXT_LENGTH) {
    return NextResponse.json(
      { error: `Field 'text' must not exceed ${MAX_TEXT_LENGTH} characters.` },
      { status: 400 }
    );
  }

  const sourceLanguage =
    body.sourceLanguage === undefined
      ? "en"
      : typeof body.sourceLanguage === "string" && body.sourceLanguage.trim().length > 0
        ? body.sourceLanguage.trim()
        : null;
  if (!sourceLanguage) {
    return NextResponse.json(
      { error: "Field 'sourceLanguage' must be a non-empty language code string." },
      { status: 400 }
    );
  }

  let mode: TranslationMode = DEFAULT_TRANSLATION_MODE;
  if (body.mode !== undefined) {
    if (
      typeof body.mode !== "string" ||
      !SUPPORTED_TRANSLATION_MODES.includes(body.mode as TranslationMode)
    ) {
      return NextResponse.json(
        {
          error: `Field 'mode' must be one of: ${SUPPORTED_TRANSLATION_MODES.join(", ")}.`,
        },
        { status: 400 }
      );
    }
    mode = body.mode as TranslationMode;
  }

  let targetLanguages: string[] | undefined;
  if (body.targetLanguages !== undefined) {
    if (
      !Array.isArray(body.targetLanguages) ||
      body.targetLanguages.some((t) => typeof t !== "string" || t.trim().length === 0)
    ) {
      return NextResponse.json(
        { error: "Field 'targetLanguages' must be an array of non-empty language code strings." },
        { status: 400 }
      );
    }
    if (body.targetLanguages.length > MAX_TARGET_CODES) {
      return NextResponse.json(
        { error: `Field 'targetLanguages' must not exceed ${MAX_TARGET_CODES} entries.` },
        { status: 400 }
      );
    }
    targetLanguages = (body.targetLanguages as string[]).map((t) => t.trim());
  }

  if (mode === "manual_selection" && (!targetLanguages || targetLanguages.length === 0)) {
    return NextResponse.json(
      {
        error:
          "Field 'targetLanguages' must contain at least one language code when mode is 'manual_selection'.",
      },
      { status: 400 }
    );
  }

  let providerIds: string[] | undefined;
  if (body.providerIds !== undefined) {
    if (
      !Array.isArray(body.providerIds) ||
      body.providerIds.some((p) => typeof p !== "string" || p.trim().length === 0)
    ) {
      return NextResponse.json(
        { error: "Field 'providerIds' must be an array of non-empty provider ID strings." },
        { status: 400 }
      );
    }
    providerIds = (body.providerIds as string[]).map((p) => p.trim());
  }

  const skipCache = body.skipCache === true;

  const { job } = createAndStartTranslationJob({
    text: body.text.trim(),
    sourceLanguage,
    mode,
    targetLanguages,
    providerIds,
    skipCache,
  });

  const { results: _omitResults, ...summary } = job;
  return NextResponse.json(
    {
      job: summary,
      links: {
        status: `/api/translate/jobs/${job.jobId}`,
        results: `/api/translate/jobs/${job.jobId}/results`,
      },
      providers: getProviderConfigurationSummaries(),
      claimsAllLanguagesInExistence: false,
    },
    { status: 202 }
  );
}
