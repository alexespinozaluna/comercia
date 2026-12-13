import { NextRequest, NextResponse } from "next/server";
import { getEstadoCuentaPublico } from "@/services/estado-cuenta-service";

// Pública (sin auth): estado de cuenta del cliente referenciado por el token.
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const data = await getEstadoCuentaPublico((await params).token);
    if (!data) return NextResponse.json({ error: "Token inválido" }, { status: 404 });
    return NextResponse.json({ data });
  } catch (err) {
    console.error("GET /api/estado-cuenta/publica error:", err);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}
