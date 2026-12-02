-- CreateTable
CREATE TABLE "Session" (
    "idSha256" CHAR(64) NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "idpIssuer" TEXT NOT NULL,
    "idpSubject" TEXT NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("idSha256")
);

-- CreateTable
CREATE TABLE "SecurityEvent" (
    "id" UUID NOT NULL,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "action" TEXT NOT NULL,
    "outcome" TEXT NOT NULL,
    "userId" TEXT,
    "idpIssuer" TEXT,
    "idpSubject" TEXT,
    "sessionIdSha256" CHAR(64),
    "requestId" TEXT,
    "detail" TEXT,

    CONSTRAINT "SecurityEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "SecurityEvent_at_idx" ON "SecurityEvent"("at");

-- CreateIndex
CREATE INDEX "SecurityEvent_userId_idx" ON "SecurityEvent"("userId");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AD-11 Part A §3: the finalized SecurityEvent action and outcome values
-- (AD11-D8, approved under D-27). Prisma cannot express a CHECK, so it is
-- written here. The Phase 2 AuditLog action/outcome values are NOT touched,
-- so contract §6 and Q19 are unchanged.
ALTER TABLE "SecurityEvent" ADD CONSTRAINT "SecurityEvent_action_check" CHECK (
    "action" IN (
        'login',
        'logout',
        'session_expired',
        'session_revoked',
        'login_refused_unmapped_subject',
        'login_refused_state',
        'login_refused_nonce',
        'login_refused_pkce',
        'login_refused_replay',
        'authz_refused',
        'origin_refused',
        'csrf_refused',
        'rate_limited'
    )
);

ALTER TABLE "SecurityEvent" ADD CONSTRAINT "SecurityEvent_outcome_check" CHECK (
    "outcome" IN ('success', 'refused')
);

-- A session's absolute lifetime must end after it began.
ALTER TABLE "Session" ADD CONSTRAINT "Session_expires_after_created_check" CHECK ("expiresAt" > "createdAt");
