import 'server-only';
import { NextResponse } from 'next/server';
import { GitHubError } from './github';

export function jsonError(error: unknown): NextResponse {
  if (error instanceof GitHubError) {
    return NextResponse.json(
      { error: error.message, hint: error.hint, status: error.status },
      { status: error.status >= 400 && error.status < 600 ? error.status : 500 },
    );
  }
  if (error instanceof SyntaxError) {
    return NextResponse.json({ error: 'The request body was not valid JSON.' }, { status: 400 });
  }
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  console.error('[bitfarm] API error:', error);
  return NextResponse.json({ error: message }, { status: 500 });
}

export function badRequest(message: string, hint?: string): NextResponse {
  return NextResponse.json({ error: message, hint }, { status: 400 });
}

export function tooMany(retryAfterSec: number): NextResponse {
  return NextResponse.json(
    { error: `Too many requests. Please wait ${retryAfterSec}s and try again.` },
    { status: 429, headers: { 'Retry-After': String(retryAfterSec) } },
  );
}
