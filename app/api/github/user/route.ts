import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/server/http';
import { getViewer } from '@/lib/server/viewer';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const viewer = await getViewer();
    return NextResponse.json({ viewer });
  } catch (error) {
    return jsonError(error);
  }
}
