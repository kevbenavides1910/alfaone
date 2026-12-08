-- Only additive DDL. Not generated from or applied to the live database.
CREATE TABLE "complaint_intakes" (
 "id" TEXT NOT NULL, "source" TEXT NOT NULL, "mailbox" TEXT, "internetMessageId" TEXT, "graphMessageId" TEXT,
 "conversationId" TEXT, "mimeHash" TEXT, "description" TEXT NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL,
 "detectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "classification" TEXT NOT NULL DEFAULT 'PENDING_REVIEW',
 "classificationReason" TEXT, "classifiedAt" TIMESTAMP(3), "createdById" TEXT NOT NULL, "classifiedById" TEXT,
 CONSTRAINT "complaint_intakes_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "complaint_intakes_mailbox_internetMessageId_key" ON "complaint_intakes"("mailbox","internetMessageId");
CREATE UNIQUE INDEX "complaint_intakes_mailbox_graphMessageId_key" ON "complaint_intakes"("mailbox","graphMessageId");
CREATE INDEX "complaint_intakes_receivedAt_idx" ON "complaint_intakes"("receivedAt");
CREATE INDEX "complaint_intakes_classification_idx" ON "complaint_intakes"("classification");
CREATE INDEX "complaint_intakes_mimeHash_idx" ON "complaint_intakes"("mimeHash");
ALTER TABLE "complaint_intakes" ADD CONSTRAINT "complaint_intakes_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_intakes" ADD CONSTRAINT "complaint_intakes_classifiedById_fkey" FOREIGN KEY ("classifiedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "complaint_sequences" ("year" INTEGER NOT NULL, "sequence" INTEGER NOT NULL, CONSTRAINT "complaint_sequences_pkey" PRIMARY KEY ("year"));
CREATE TABLE "complaint_cases" (
 "id" TEXT NOT NULL, "code" TEXT NOT NULL, "year" INTEGER NOT NULL, "sequence" INTEGER NOT NULL,
 "type" TEXT NOT NULL, "clientName" TEXT NOT NULL, "contact" TEXT, "area" TEXT, "description" TEXT NOT NULL,
 "receivedAt" TIMESTAMP(3) NOT NULL, "registeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "status" TEXT NOT NULL DEFAULT 'RECIBIDA', "ownerId" TEXT, "createdById" TEXT NOT NULL,
 "lastMeaningfulActionAt" TIMESTAMP(3), "lastExternalReplyAt" TIMESTAMP(3), "closedAt" TIMESTAMP(3), "result" TEXT,
 CONSTRAINT "complaint_cases_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "complaint_cases_code_key" ON "complaint_cases"("code");
CREATE UNIQUE INDEX "complaint_cases_year_sequence_key" ON "complaint_cases"("year","sequence");
CREATE INDEX "complaint_cases_receivedAt_idx" ON "complaint_cases"("receivedAt");
CREATE INDEX "complaint_cases_status_idx" ON "complaint_cases"("status");
CREATE INDEX "complaint_cases_ownerId_idx" ON "complaint_cases"("ownerId");
ALTER TABLE "complaint_cases" ADD CONSTRAINT "complaint_cases_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "complaint_cases" ADD CONSTRAINT "complaint_cases_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "complaint_case_intakes" (
 "caseId" TEXT NOT NULL, "intakeId" TEXT NOT NULL, CONSTRAINT "complaint_case_intakes_pkey" PRIMARY KEY ("caseId","intakeId")
);
CREATE UNIQUE INDEX "complaint_case_intakes_intakeId_key" ON "complaint_case_intakes"("intakeId");
ALTER TABLE "complaint_case_intakes" ADD CONSTRAINT "complaint_case_intakes_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "complaint_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_case_intakes" ADD CONSTRAINT "complaint_case_intakes_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "complaint_intakes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "complaint_messages" (
 "id" TEXT NOT NULL, "intakeId" TEXT NOT NULL, "caseId" TEXT, "sender" TEXT NOT NULL, "recipients" TEXT NOT NULL,
 "subject" TEXT, "direction" TEXT NOT NULL, "mimePath" TEXT, "mimeHash" TEXT, "receivedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "complaint_messages_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "complaint_messages_mimeHash_idx" ON "complaint_messages"("mimeHash");
CREATE INDEX "complaint_messages_receivedAt_idx" ON "complaint_messages"("receivedAt");
ALTER TABLE "complaint_messages" ADD CONSTRAINT "complaint_messages_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "complaint_intakes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_messages" ADD CONSTRAINT "complaint_messages_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "complaint_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "complaint_events" (
 "id" TEXT NOT NULL, "caseId" TEXT, "intakeId" TEXT, "actorId" TEXT NOT NULL,
 "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "field" TEXT NOT NULL,
 "previousValue" TEXT, "newValue" TEXT, "note" TEXT, "evidencePath" TEXT,
 CONSTRAINT "complaint_events_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "complaint_events_caseId_occurredAt_idx" ON "complaint_events"("caseId","occurredAt");
CREATE INDEX "complaint_events_intakeId_occurredAt_idx" ON "complaint_events"("intakeId","occurredAt");
ALTER TABLE "complaint_events" ADD CONSTRAINT "complaint_events_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "complaint_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_events" ADD CONSTRAINT "complaint_events_intakeId_fkey" FOREIGN KEY ("intakeId") REFERENCES "complaint_intakes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_events" ADD CONSTRAINT "complaint_events_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "complaint_actions" (
 "id" TEXT NOT NULL, "caseId" TEXT NOT NULL, "ownerId" TEXT, "task" TEXT NOT NULL,
 "dueAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3), "evidencePath" TEXT,
 CONSTRAINT "complaint_actions_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "complaint_actions_caseId_idx" ON "complaint_actions"("caseId");
ALTER TABLE "complaint_actions" ADD CONSTRAINT "complaint_actions_caseId_fkey" FOREIGN KEY ("caseId") REFERENCES "complaint_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "complaint_actions" ADD CONSTRAINT "complaint_actions_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "complaint_sync_cursors" (
 "id" TEXT NOT NULL, "mailbox" TEXT NOT NULL, "folder" TEXT NOT NULL,
 "cursor" TEXT, "lastSuccessAt" TIMESTAMP(3), "lastErrorAt" TIMESTAMP(3), "lastError" TEXT,
 CONSTRAINT "complaint_sync_cursors_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "complaint_sync_cursors_mailbox_folder_key" ON "complaint_sync_cursors"("mailbox","folder");
