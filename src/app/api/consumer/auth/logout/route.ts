import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/errors";
import { clearConsumerSessionCookie } from "@/server/auth/consumer-cookies";

export async function POST() {
  try {
    await clearConsumerSessionCookie();
    return NextResponse.json({
      success: true,
      message: "Berhasil keluar dari akun pembeli.",
    });
  } catch (error) {
    return handleApiError(error);
  }
}
