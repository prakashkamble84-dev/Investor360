export type PlatformRole =
  | 'SUPER_ADMIN'
  | 'RESEARCH_ANALYST'
  | 'COMPLIANCE_REVIEWER'
  | 'INVESTOR';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_VERIFICATION' | 'DELETION_REQUESTED';

export type PlatformPermission =
  | 'users:manage'
  | 'roles:assign'
  | 'research:draft'
  | 'research:review'
  | 'compliance:review'
  | 'research:publish'
  | 'research:withdraw'
  | 'grievances:file'
  | 'grievances:manage'
  | 'platform:settings'
  | 'audit:read'
  | 'emergency:lockdown'
  | 'privacy:self'
  | 'portfolio:self'
  | 'regulated_advice:provide';

export type ResearchWorkflowStatus =
  | 'DRAFT'
  | 'RESEARCH_REVIEW'
  | 'COMPLIANCE_REVIEW'
  | 'APPROVED'
  | 'PUBLISHED'
  | 'UPDATED'
  | 'WITHDRAWN';

export type ResearchClassification = 'GENERAL_RESEARCH' | 'PERSONALISED_ADVICE';

export type GrievanceStatus = 'OPEN' | 'UNDER_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';

export type DisclosureType =
  | 'RESEARCH_METHODOLOGY'
  | 'CONFLICT_OF_INTEREST'
  | 'RISK_DISCLOSURE'
  | 'GENERAL_VS_ADVICE'
  | 'REGISTRATION_STATUS';

export interface PlatformUserProfile {
  id: string;
  email: string;
  displayName: string;
  role: PlatformRole;
  accountStatus: AccountStatus;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaEnforced: boolean;
  migratedFromOwnerLock: boolean;
  dataRetentionDays: number;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformGovernanceSettings {
  publicRegistrationEnabled: boolean;
  personalisedAdviceEnabled: boolean;
  paidServicesEnabled: boolean;
  liveAutomatedAlertsEnabled: boolean;
  enforceAdminMfa: boolean;
  emergencyLockdown: boolean;
  publicationFreeze: boolean;
  retentionPolicyDays: number;
  sebiRaRegistrationNumber: string | null;
  sebiIaRegistrationNumber: string | null;
  sebiComplianceStatus: 'PENDING_LEGAL_AND_REGULATORY_APPROVAL' | 'LEGAL_COUNSEL_REVIEW' | 'APPROVED_BY_COUNSEL';
  legalApprovalReference: string | null;
  updatedAt: string;
  updatedByUserId: string | null;
}

export interface ResearchPublicationRevision {
  id: string;
  publicationId: string;
  fromStatus: ResearchWorkflowStatus | null;
  toStatus: ResearchWorkflowStatus;
  actorUserId: string;
  actorRole: PlatformRole;
  note: string;
  recordedAt: string;
}

export interface ResearchPublicationRecord {
  id: string;
  symbol: string;
  companyName: string;
  title: string;
  summary: string;
  classification: ResearchClassification;
  status: ResearchWorkflowStatus;
  authorUserId: string;
  researchReviewerUserId: string | null;
  complianceReviewerUserId: string | null;
  methodologyDisclosure: string;
  conflictOfInterestDisclosure: string;
  riskDisclosure: string;
  registrationDisclosure: string;
  historicalPerformanceRef: string | null;
  publishedAt: string | null;
  withdrawnReason: string | null;
  createdAt: string;
  updatedAt: string;
  revisions: ResearchPublicationRevision[];
}

export interface ComplianceDisclosureRecord {
  id: string;
  disclosureType: DisclosureType;
  version: string;
  title: string;
  content: string;
  isActive: boolean;
  effectiveFrom: string;
}

export interface InvestorGrievanceRecord {
  id: string;
  userId: string;
  subject: string;
  description: string;
  category: 'RESEARCH_ACCURACY' | 'DISCLOSURE' | 'PRIVACY' | 'NOTIFICATION_CONSENT' | 'ACCESS' | 'OTHER';
  status: GrievanceStatus;
  slaDueAt: string;
  assignedToUserId: string | null;
  resolutionNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserConsentRecord {
  id: string;
  userId: string;
  consentType: 'GENERAL_RESEARCH_DISCLAIMER' | 'PRIVACY_POLICY' | 'DATA_RETENTION' | 'WHATSAPP_ALERTS';
  policyVersion: string;
  granted: boolean;
  consentText: string;
  recordedAt: string;
}

export interface PrivacyDataRequestRecord {
  id: string;
  userId: string;
  requestType: 'DATA_EXPORT' | 'ACCOUNT_DELETION';
  status: 'COMPLETED' | 'PENDING_REVIEW' | 'REJECTED';
  confirmationText: string | null;
  createdAt: string;
  processedAt: string | null;
}

export interface UserSessionRecord {
  id: string;
  userId: string;
  deviceLabel: string;
  ipMasked: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  revokedAt: string | null;
  isCurrent: boolean;
}

export interface ImmutableAuditLogEntry {
  id: string;
  seq: number;
  actorUserId: string | null;
  actorRole: PlatformRole | 'SYSTEM';
  action: string;
  resourceType: string;
  resourceId: string | null;
  outcome: 'ALLOWED' | 'DENIED' | 'ERROR';
  summary: string;
  prevHash: string;
  entryHash: string;
  recordedAt: string;
}

export interface AdminControlCentreDashboardResponse {
  currentUser: PlatformUserProfile;
  permissions: PlatformPermission[];
  mfaRequirementSatisfied: boolean;
  governance: PlatformGovernanceSettings;
  users: PlatformUserProfile[];
  publications: ResearchPublicationRecord[];
  disclosures: ComplianceDisclosureRecord[];
  grievances: InvestorGrievanceRecord[];
  consents: UserConsentRecord[];
  privacyRequests: PrivacyDataRequestRecord[];
  sessions: UserSessionRecord[];
  auditLogs: ImmutableAuditLogEntry[];
  auditChainValid: boolean;
  platformHealthSummary: {
    supabaseConfigured: boolean;
    migrationNote: string;
    whatsappKillSwitchOn: boolean;
    whatsappMetaStatus: string;
    activeSecurityAlerts: number;
    estimatedApiCost24hUsd: number | null;
  };
  fetchedAt: string;
}
