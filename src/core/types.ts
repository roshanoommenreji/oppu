export type Step = 'requirements' | 'design' | 'plan' | 'build' | 'deploy';
export type Env = 'dev' | 'staging' | 'prod';
export type Tier = 0 | 1 | 2;
export type SubjectKind = 'artifact' | 'command' | 'commit';

export interface Policy {
  baseTier: Record<Step, Tier>;
  prodRaises: boolean;           // prod env raises the tier by 1
  sensitiveDataTier: Tier;       // floor when sensitive data is touched
  incidentRaises: boolean;       // an open incident on the service raises by 1
  rejectionThreshold: number;    // this many recent rejections of the agent raises by 1
}

export interface Context {
  step: Step;
  env: Env;
  sensitiveData: boolean;
  openIncidents: number;
  recentRejections: number;
}

export interface Signer { accountId: string; isAgent: boolean }

export interface TokenRecord {
  id: string;
  subjectHash: string;
  expiresAt: number;     // epoch ms
  usedAt: number | null;
}

export interface Passport {
  agentName: string;
  connectedBy: string;   // accountId of the human whose MCP session it uses
  ownerId: string;
  expiresAt: number;
  revoked: boolean;
}
