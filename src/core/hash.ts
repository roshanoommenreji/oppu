import { createHash } from 'node:crypto';
import type { SubjectKind } from './types';

export function subjectHash(kind: SubjectKind, content: string): string {
  const body = kind === 'commit' ? content.trim().toLowerCase() : content.replace(/\r\n/g, '\n');
  return createHash('sha256').update(`${kind}\n${body}`).digest('hex');
}
