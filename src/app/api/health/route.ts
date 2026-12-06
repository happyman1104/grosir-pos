import { NextResponse } from "next/server";
import { prisma } from "@/infrastructure/database/prisma";

export const dynamic = "force-dynamic";

/**
 * Endpoint pemantauan kesehatan layanan (load balancer, Docker, atau Uptime monitor).
 * Menguji konektivitas database secara ringan tanpa membocorkan informasi sensitif.
 */
export async function GET() {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    const dbLatencyMs = Date.now() - startedAt;

    return NextResponse.json(
      {
        status: "ok",
        db: "up",
        dbLatencyMs,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  } catch {
    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}
