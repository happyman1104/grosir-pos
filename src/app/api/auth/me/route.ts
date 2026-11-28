import { NextResponse } from "next/server";
import { handleApiError, UnauthorizedError } from "@/lib/errors";
import { clearSessionCookie } from "@/server/auth/cookies";
import { getVerifiedAuthContext } from "@/server/auth/guard";

export async function GET() {
  try {
    const context = await getVerifiedAuthContext();
    if (!context) {
      await clearSessionCookie();
      throw new UnauthorizedError();
    }
    return NextResponse.json({
      success: true,
      data: context,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
