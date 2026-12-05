import { createHash } from 'node:crypto';
import type { SubjectKind } from './types';

export function subjectHash(kind: SubjectKind, content: string): string {
  const body = kind === 'commit' ? content.trim().toLowerCase() : content.replace(/\r\n/g, '\n');
  return createHash('sha256').update(`${kind}\n${body}`).digest('hex');
}

// What a merge signature covers: one exact head commit, in one repository, on one pull request.
// The same commit in another repository or PR hashes differently, so a signature can't be replayed there.
export interface MergeSubject { headCommit: string; repository: string; pullRequestId: number }

export function mergeSubjectHash(s: MergeSubject): string {
  return subjectHash('commit', `${s.headCommit.trim()}\n${s.repository.trim()}\npr ${s.pullRequestId}`);
}
