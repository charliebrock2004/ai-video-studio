import { NextResponse } from "next/server";
import { inspectSetup } from "@/lib/setup";

export const dynamic = "force-dynamic";

/**
 * Deployment health and configuration report.
 *
 * Deliberately unauthenticated: it is the first thing you need after a deploy,
 * and requiring a session would be circular when the database is the thing that
 * is broken. It reports only which environment variables are missing — never
 * their values.
 */
export async function GET() {
  try {
    const report = await inspectSetup();
    return NextResponse.json(report, { status: report.ready ? 200 : 503 });
  } catch (error) {
    return NextResponse.json(
      {
        ready: false,
        error:
          error instanceof Error
            ? error.message
            : "Configuration could not be inspected.",
      },
      { status: 503 },
    );
  }
}
