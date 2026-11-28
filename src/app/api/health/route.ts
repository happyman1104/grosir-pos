import { NextResponse } from "next/server";
import { prisma } from "@/infrastructure/database/prisma";
import { formatJakartaDateTime, nowUtc } from "@/lib/timezone";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;

    const utcNow = nowUtc();

    return NextResponse.json({
      status: "ok",
      database: "connected",
      timestampUtc: utcNow.toISOString(),
      timestampJakarta: formatJakartaDateTime(utcNow),
    });
  } catch (error) {
    console.error("[HEALTH_CHECK_ERROR]", error);
    return NextResponse.json(
      {
        status: "error",
        database: "disconnected",
        message: "Koneksi database tidak tersedia.",
      },
      { status: 500 },
    );
  }
}
