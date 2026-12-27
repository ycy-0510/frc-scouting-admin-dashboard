import { NextResponse } from 'next/server';
import { PermissionError } from '@/lib/permissions';

export function errorResponse(error: unknown, fallback: string) {
  if (error instanceof PermissionError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  console.error(`${fallback}:`, error);
  return NextResponse.json({ error: fallback }, { status: 500 });
}
