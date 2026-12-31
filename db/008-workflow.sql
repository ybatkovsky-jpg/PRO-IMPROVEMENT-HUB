-- SP-03A transactional workflow domain. All tenant-owned references are scoped.
CREATE TABLE hub_feedback (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, product_id uuid NOT NULL,
 source_type text NOT NULL CHECK(source_type IN ('MANUAL','WEB','EMAIL','IMPORT','INTEGRATION')),
 original_text text NOT NULL CHECK(length(trim(original_text)) BETWEEN 1 AND 50000),
 reporter_id uuid NOT NULL, source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(source_metadata)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(id,org_id,product_id),
 FOREIGN KEY(org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(reporter_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);
CREATE INDEX hub_feedback_product_created ON hub_feedback(org_id,product_id,created_at DESC);

CREATE TABLE hub_feedback_annotation (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), feedback_id uuid NOT NULL, org_id uuid NOT NULL,
 product_id uuid NOT NULL, author_id uuid NOT NULL, body text NOT NULL CHECK(length(trim(body)) BETWEEN 1 AND 10000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(feedback_id,org_id,product_id) REFERENCES hub_feedback(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(author_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_improvement_request (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, product_id uuid NOT NULL,
 request_key text NOT NULL CHECK(request_key ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'),
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 200),
 problem text NOT NULL CHECK(length(trim(problem)) BETWEEN 1 AND 20000),
 desired_outcome text NOT NULL CHECK(length(trim(desired_outcome)) BETWEEN 1 AND 20000),
 priority text NOT NULL DEFAULT 'NORMAL' CHECK(priority IN ('LOW','NORMAL','HIGH','CRITICAL')),
 status text NOT NULL DEFAULT 'DRAFT' CHECK(status IN (
 'DRAFT','TRIAGE','ANALYSIS','NEEDS_CLARIFICATION','READY_FOR_SPECIFICATION','OWNER_REVIEW',
 'APPROVED','PLANNED','IMPLEMENTING','TECHNICAL_VERIFICATION','INDEPENDENT_REVIEW','OWNER_ACCEPTANCE',
 'ACCEPTED','CLOSED','REJECTED','DUPLICATE','DEFERRED','BLOCKED','RETURNED_FOR_REWORK','CANCELLED')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,org_id,product_id), UNIQUE(org_id,product_id,request_key),
 FOREIGN KEY(org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);
CREATE INDEX hub_request_product_status ON hub_improvement_request(org_id,product_id,status,updated_at DESC);

CREATE TABLE hub_feedback_request_link (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, product_id uuid NOT NULL,
 feedback_id uuid NOT NULL, request_id uuid NOT NULL,
 link_type text NOT NULL CHECK(link_type IN ('ORIGINATES','SUPPORTS','DUPLICATE_OF','CONTRADICTS','SPLIT_FROM')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(feedback_id,request_id,link_type),
 FOREIGN KEY(feedback_id,org_id,product_id) REFERENCES hub_feedback(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(request_id,org_id,product_id) REFERENCES hub_improvement_request(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_requirement_version (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL, org_id uuid NOT NULL, product_id uuid NOT NULL,
 version integer NOT NULL CHECK(version>0), scope_in jsonb NOT NULL DEFAULT '[]'::jsonb,
 scope_out jsonb NOT NULL DEFAULT '[]'::jsonb, assumptions jsonb NOT NULL DEFAULT '[]'::jsonb,
 open_questions jsonb NOT NULL DEFAULT '[]'::jsonb, risk jsonb NOT NULL DEFAULT '{}'::jsonb,
 rationale text NOT NULL CHECK(length(trim(rationale)) BETWEEN 1 AND 20000),
 content_sha256 text NOT NULL CHECK(content_sha256 ~ '^[0-9a-f]{64}$'),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,request_id,org_id,product_id), UNIQUE(request_id,version),
 FOREIGN KEY(request_id,org_id,product_id) REFERENCES hub_improvement_request(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 CHECK(jsonb_typeof(scope_in)='array' AND jsonb_typeof(scope_out)='array'
 AND jsonb_typeof(assumptions)='array' AND jsonb_typeof(open_questions)='array' AND jsonb_typeof(risk)='object')
);

CREATE TABLE hub_acceptance_criterion (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), requirement_version_id uuid NOT NULL, request_id uuid NOT NULL,
 org_id uuid NOT NULL, product_id uuid NOT NULL,
 criterion_key text NOT NULL CHECK(criterion_key ~ '^[A-Z0-9][A-Z0-9._-]{1,39}$'),
 scenario text NOT NULL CHECK(length(trim(scenario)) BETWEEN 1 AND 10000),
 expected_result text NOT NULL CHECK(length(trim(expected_result)) BETWEEN 1 AND 10000),
 verification_method text NOT NULL CHECK(length(trim(verification_method)) BETWEEN 1 AND 2000),
 mandatory boolean NOT NULL DEFAULT true, sort_order integer NOT NULL DEFAULT 0,
 UNIQUE(requirement_version_id,criterion_key),
 FOREIGN KEY(requirement_version_id,request_id,org_id,product_id)
 REFERENCES hub_requirement_version(id,request_id,org_id,product_id) ON DELETE RESTRICT
);

CREATE TABLE hub_requirement_approval (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), requirement_version_id uuid NOT NULL, request_id uuid NOT NULL,
 org_id uuid NOT NULL, product_id uuid NOT NULL, approved_by uuid NOT NULL,
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(requirement_version_id),
 FOREIGN KEY(requirement_version_id,request_id,org_id,product_id)
 REFERENCES hub_requirement_version(id,request_id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(approved_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_work_item (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, product_id uuid NOT NULL,
 request_id uuid NOT NULL, requirement_version_id uuid NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 2 AND 200), description text NOT NULL DEFAULT '',
 role text NOT NULL CHECK(role IN ('ANALYST','IMPLEMENTER','REVIEWER','CONTRIBUTOR')),
 assignee_id uuid, implementer_id uuid,
 status text NOT NULL DEFAULT 'TODO' CHECK(status IN ('TODO','READY','IN_PROGRESS','REVIEW','DONE','BLOCKED','CANCELLED')),
 version integer NOT NULL DEFAULT 1 CHECK(version>0), created_by uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 UNIQUE(id,org_id,product_id),
 FOREIGN KEY(request_id,org_id,product_id) REFERENCES hub_improvement_request(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(requirement_version_id,request_id,org_id,product_id)
 REFERENCES hub_requirement_version(id,request_id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(assignee_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 FOREIGN KEY(implementer_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);
CREATE INDEX hub_work_item_request_status ON hub_work_item(org_id,product_id,request_id,status);

CREATE TABLE hub_work_item_dependency (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, product_id uuid NOT NULL,
 predecessor_id uuid NOT NULL, successor_id uuid NOT NULL,
 dependency_type text NOT NULL DEFAULT 'BLOCKS' CHECK(dependency_type IN ('BLOCKS','RELATES_TO')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(predecessor_id<>successor_id), UNIQUE(predecessor_id,successor_id),
 FOREIGN KEY(predecessor_id,org_id,product_id) REFERENCES hub_work_item(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(successor_id,org_id,product_id) REFERENCES hub_work_item(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(created_by,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);
CREATE FUNCTION hub_guard_dependency_cycle() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 -- Serialize edge creation so two concurrent opposite edges cannot both pass the cycle check.
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.org_id::text || ':' || NEW.product_id::text,0));
 IF NEW.dependency_type='BLOCKS' AND EXISTS (
  WITH RECURSIVE reachable(id) AS (
   SELECT d.successor_id FROM public.hub_work_item_dependency d
    WHERE d.org_id=NEW.org_id AND d.product_id=NEW.product_id AND d.dependency_type='BLOCKS' AND d.predecessor_id=NEW.successor_id
   UNION
   SELECT d.successor_id FROM public.hub_work_item_dependency d JOIN reachable r ON d.predecessor_id=r.id
    WHERE d.org_id=NEW.org_id AND d.product_id=NEW.product_id AND d.dependency_type='BLOCKS'
  ) SELECT 1 FROM reachable WHERE id=NEW.predecessor_id
 ) THEN RAISE EXCEPTION 'Dependency cycle' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_work_item_dependency_cycle BEFORE INSERT ON hub_work_item_dependency
 FOR EACH ROW EXECUTE FUNCTION hub_guard_dependency_cycle();

CREATE TABLE hub_evidence_record (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_item_id uuid NOT NULL, org_id uuid NOT NULL, product_id uuid NOT NULL,
 evidence_type text NOT NULL CHECK(evidence_type IN ('TEST','BUILD','LINT','TYPECHECK','BROWSER','MANUAL','DOCUMENT')),
 provenance_type text NOT NULL CHECK(provenance_type IN ('MACHINE_VERIFIED','MANUAL_ASSERTION')),
 actor_id uuid NOT NULL, tool_name text, tool_version text, source_uri text, command_or_scenario text,
 target_commit_sha text, environment_id text, exit_code integer,
 artifact_sha256 text CHECK(artifact_sha256 IS NULL OR artifact_sha256 ~ '^[0-9a-f]{64}$'),
 limitations jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(limitations)='array'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(work_item_id,org_id,product_id) REFERENCES hub_work_item(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(actor_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_work_review (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), work_item_id uuid NOT NULL, org_id uuid NOT NULL, product_id uuid NOT NULL,
 reviewer_id uuid NOT NULL, verdict text NOT NULL CHECK(verdict IN ('ACCEPTED','CHANGES_REQUIRED','BLOCKED','NOT_VERIFIABLE')),
 findings jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(findings)='array'),
 evidence_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(evidence_snapshot)='array'),
 reviewed_commit_sha text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(work_item_id,org_id,product_id) REFERENCES hub_work_item(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(reviewer_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_owner_decision (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), request_id uuid NOT NULL, requirement_version_id uuid NOT NULL,
 org_id uuid NOT NULL, product_id uuid NOT NULL,
 decision_type text NOT NULL CHECK(decision_type IN ('APPROVE_SCOPE','ACCEPT','ACCEPT_WITH_CONDITIONS','RETURN','REJECT','DEFER')),
 rationale text NOT NULL CHECK(length(trim(rationale)) BETWEEN 1 AND 10000),
 actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(request_id,org_id,product_id) REFERENCES hub_improvement_request(id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(requirement_version_id,request_id,org_id,product_id)
 REFERENCES hub_requirement_version(id,request_id,org_id,product_id) ON DELETE RESTRICT,
 FOREIGN KEY(actor_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);

CREATE TABLE hub_audit_event (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, org_id uuid NOT NULL, product_id uuid NOT NULL,
 actor_type text NOT NULL CHECK(actor_type IN ('USER','SYSTEM')), actor_id uuid,
 action text NOT NULL CHECK(length(trim(action)) BETWEEN 1 AND 120),
 target_type text NOT NULL CHECK(length(trim(target_type)) BETWEEN 1 AND 80), target_id uuid NOT NULL,
 before_digest text CHECK(before_digest IS NULL OR before_digest ~ '^[0-9a-f]{64}$'),
 after_digest text CHECK(after_digest IS NULL OR after_digest ~ '^[0-9a-f]{64}$'),
 reason text NOT NULL DEFAULT '', correlation_id uuid NOT NULL DEFAULT gen_random_uuid(),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((actor_type='USER' AND actor_id IS NOT NULL) OR (actor_type='SYSTEM' AND actor_id IS NULL)),
 FOREIGN KEY(org_id,product_id) REFERENCES hub_product(org_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(actor_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT
);
CREATE INDEX hub_audit_target ON hub_audit_event(org_id,product_id,target_type,target_id,id DESC);

CREATE TABLE hub_idempotency (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org_id uuid NOT NULL, actor_id uuid NOT NULL,
 idempotency_key text NOT NULL CHECK(length(idempotency_key) BETWEEN 16 AND 128),
 operation text NOT NULL CHECK(length(trim(operation)) BETWEEN 1 AND 120),
 request_sha256 text NOT NULL CHECK(request_sha256 ~ '^[0-9a-f]{64}$'),
 response_status integer NOT NULL CHECK(response_status BETWEEN 100 AND 599),
 response_body jsonb NOT NULL CHECK(jsonb_typeof(response_body)='object'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(), expires_at timestamptz NOT NULL,
 UNIQUE(org_id,actor_id,idempotency_key,operation),
 FOREIGN KEY(actor_id,org_id) REFERENCES hub_membership(account_id,org_id) ON DELETE RESTRICT,
 CHECK(expires_at>created_at)
);

CREATE FUNCTION hub_domain_append_only() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'Domain evidence is append-only' USING ERRCODE='42501'; END $$;
CREATE TRIGGER hub_feedback_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_feedback FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_feedback_annotation_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_feedback_annotation FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_feedback_link_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_feedback_request_link FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_requirement_version_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_requirement_version FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_acceptance_criterion_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_acceptance_criterion FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_requirement_approval_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_requirement_approval FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_work_item_dependency_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_work_item_dependency FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_evidence_record_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_evidence_record FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_work_review_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_work_review FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_owner_decision_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_owner_decision FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE TRIGGER hub_audit_event_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON hub_audit_event FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();
CREATE FUNCTION hub_idempotency_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' OR TG_OP='TRUNCATE' THEN
  RAISE EXCEPTION 'Idempotency record is immutable' USING ERRCODE='42501';
 END IF;
 IF OLD.expires_at > clock_timestamp() THEN
  RAISE EXCEPTION 'Unexpired idempotency record cannot be deleted' USING ERRCODE='42501';
 END IF;
 RETURN OLD;
END $$;
CREATE TRIGGER hub_idempotency_guard BEFORE UPDATE OR DELETE ON hub_idempotency
 FOR EACH ROW EXECUTE FUNCTION hub_idempotency_guard();
CREATE TRIGGER hub_idempotency_no_truncate BEFORE TRUNCATE ON hub_idempotency
 FOR EACH STATEMENT EXECUTE FUNCTION hub_domain_append_only();

-- Database-level authority and lifecycle guards complement the service layer.
CREATE FUNCTION hub_require_owner_actor() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 PERFORM 1 FROM public.hub_improvement_request q
  WHERE q.id=NEW.request_id AND q.org_id=NEW.org_id AND q.product_id=NEW.product_id FOR UPDATE;
 IF NOT EXISTS (
   SELECT 1 FROM public.hub_membership m
    WHERE m.account_id=NEW.approved_by AND m.org_id=NEW.org_id AND m.is_owner
 ) THEN RAISE EXCEPTION 'Organization owner required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS (
   SELECT 1 FROM public.hub_requirement_version v
    WHERE v.id=NEW.requirement_version_id
      AND v.request_id=NEW.request_id AND v.org_id=NEW.org_id AND v.product_id=NEW.product_id
      AND v.version=(SELECT max(latest.version) FROM public.hub_requirement_version latest
        WHERE latest.request_id=NEW.request_id AND latest.org_id=NEW.org_id AND latest.product_id=NEW.product_id)
 ) THEN
   RAISE EXCEPTION 'Only the latest requirement version can be approved' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_requirement_approval_owner BEFORE INSERT ON hub_requirement_approval
 FOR EACH ROW EXECUTE FUNCTION hub_require_owner_actor();

CREATE FUNCTION hub_owner_decision_actor() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM public.hub_membership m
    WHERE m.account_id=NEW.actor_id AND m.org_id=NEW.org_id AND m.is_owner
 ) THEN RAISE EXCEPTION 'Organization owner required' USING ERRCODE='42501'; END IF;
 IF NEW.decision_type IN ('ACCEPT','ACCEPT_WITH_CONDITIONS') AND NOT EXISTS (
   SELECT 1 FROM public.hub_improvement_request q WHERE q.id=NEW.request_id
    AND q.org_id=NEW.org_id AND q.product_id=NEW.product_id AND q.status='OWNER_ACCEPTANCE'
 ) THEN RAISE EXCEPTION 'Request must be in OWNER_ACCEPTANCE state' USING ERRCODE='23514'; END IF;
 IF NEW.decision_type IN ('ACCEPT','ACCEPT_WITH_CONDITIONS') AND (
   NOT EXISTS (SELECT 1 FROM public.hub_work_item w
     WHERE w.request_id=NEW.request_id AND w.org_id=NEW.org_id AND w.product_id=NEW.product_id)
   OR EXISTS (SELECT 1 FROM public.hub_work_item w
     WHERE w.request_id=NEW.request_id AND w.org_id=NEW.org_id AND w.product_id=NEW.product_id
       AND (w.status<>'DONE' OR NOT EXISTS (SELECT 1 FROM public.hub_work_review r
         WHERE r.work_item_id=w.id AND r.org_id=w.org_id AND r.product_id=w.product_id AND r.verdict='ACCEPTED')))
 ) THEN RAISE EXCEPTION 'All work items need accepted reviews before owner acceptance' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_owner_decision_owner BEFORE INSERT ON hub_owner_decision
 FOR EACH ROW EXECUTE FUNCTION hub_owner_decision_actor();

CREATE FUNCTION hub_work_item_approval_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
BEGIN
 IF NOT EXISTS (
   SELECT 1 FROM public.hub_requirement_approval a
    JOIN public.hub_requirement_version v ON v.id=a.requirement_version_id
    WHERE a.requirement_version_id=NEW.requirement_version_id
      AND a.request_id=NEW.request_id AND a.org_id=NEW.org_id AND a.product_id=NEW.product_id
      AND v.version=(SELECT max(v2.version) FROM public.hub_requirement_version v2 WHERE v2.request_id=NEW.request_id)
 ) THEN RAISE EXCEPTION 'Latest approved requirement version required' USING ERRCODE='23514'; END IF;
 IF NOT EXISTS (SELECT 1 FROM public.hub_improvement_request q
   WHERE q.id=NEW.request_id AND q.org_id=NEW.org_id AND q.product_id=NEW.product_id
     AND q.status IN ('APPROVED','PLANNED','IMPLEMENTING')) THEN
   RAISE EXCEPTION 'Request must be approved before work item creation' USING ERRCODE='23514';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_work_item_approval_required BEFORE INSERT ON hub_work_item
 FOR EACH ROW EXECUTE FUNCTION hub_work_item_approval_guard();

CREATE FUNCTION hub_work_review_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
DECLARE implementer uuid;
DECLARE is_reviewer boolean;
BEGIN
 SELECT w.implementer_id INTO implementer FROM public.hub_work_item w
  WHERE w.id=NEW.work_item_id AND w.org_id=NEW.org_id AND w.product_id=NEW.product_id AND w.status='REVIEW';
 IF implementer IS NULL OR implementer=NEW.reviewer_id THEN
  RAISE EXCEPTION 'Independent reviewer required' USING ERRCODE='42501';
 END IF;
 IF NEW.verdict='ACCEPTED' AND (NEW.reviewed_commit_sha IS NULL OR jsonb_array_length(NEW.evidence_snapshot)=0) THEN
  RAISE EXCEPTION 'Accepted review requires commit and evidence snapshot' USING ERRCODE='23514';
 END IF;
 SELECT EXISTS (
   SELECT 1 FROM public.hub_membership m WHERE m.account_id=NEW.reviewer_id AND m.org_id=NEW.org_id AND m.is_owner
   UNION ALL
   SELECT 1 FROM public.hub_grant g WHERE g.account_id=NEW.reviewer_id
     AND g.org_id=NEW.org_id AND g.product_id=NEW.product_id AND g.role='reviewer'
 ) INTO is_reviewer;
 IF NOT is_reviewer THEN RAISE EXCEPTION 'Reviewer role required' USING ERRCODE='42501'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER hub_work_review_authority BEFORE INSERT ON hub_work_review
 FOR EACH ROW EXECUTE FUNCTION hub_work_review_guard();

CREATE FUNCTION hub_work_item_transition_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
DECLARE allowed text[];
BEGIN
 IF NEW.status=OLD.status THEN RETURN NEW; END IF;
 allowed := CASE OLD.status
  WHEN 'TODO' THEN ARRAY['READY','CANCELLED']
  WHEN 'READY' THEN ARRAY['IN_PROGRESS','BLOCKED','CANCELLED']
  WHEN 'IN_PROGRESS' THEN ARRAY['REVIEW','BLOCKED','CANCELLED']
  WHEN 'REVIEW' THEN ARRAY['DONE','IN_PROGRESS','BLOCKED']
  WHEN 'BLOCKED' THEN ARRAY['READY','IN_PROGRESS','CANCELLED']
  ELSE ARRAY[]::text[] END;
 IF NOT NEW.status=ANY(allowed) THEN
  RAISE EXCEPTION 'Invalid work item transition' USING ERRCODE='23514';
 END IF;
 IF NEW.status='IN_PROGRESS' THEN
  IF NOT EXISTS (SELECT 1 FROM public.hub_requirement_approval a
    WHERE a.requirement_version_id=NEW.requirement_version_id AND a.request_id=NEW.request_id
      AND a.org_id=NEW.org_id AND a.product_id=NEW.product_id) THEN
   RAISE EXCEPTION 'Approved requirement version required' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.hub_work_item_dependency d
    JOIN public.hub_work_item p ON p.id=d.predecessor_id AND p.org_id=d.org_id AND p.product_id=d.product_id
    WHERE d.successor_id=NEW.id AND d.org_id=NEW.org_id AND d.product_id=NEW.product_id
      AND d.dependency_type='BLOCKS' AND p.status<>'DONE') THEN
   RAISE EXCEPTION 'Blocking dependencies incomplete' USING ERRCODE='23514';
  END IF;
 END IF;
 IF NEW.status='DONE' AND NOT EXISTS (
   SELECT 1 FROM public.hub_work_review r WHERE r.work_item_id=NEW.id
     AND r.org_id=NEW.org_id AND r.product_id=NEW.product_id AND r.verdict='ACCEPTED'
 ) THEN RAISE EXCEPTION 'Accepted review required before DONE' USING ERRCODE='23514'; END IF;
 NEW.version := OLD.version + 1;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER hub_work_item_transition BEFORE UPDATE OF status ON hub_work_item
 FOR EACH ROW EXECUTE FUNCTION hub_work_item_transition_guard();

CREATE FUNCTION hub_request_transition_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path=pg_catalog AS $$
DECLARE allowed text[];
BEGIN
 IF NEW.status=OLD.status THEN RETURN NEW; END IF;
 allowed := CASE OLD.status
  WHEN 'DRAFT' THEN ARRAY['TRIAGE','CANCELLED']
  WHEN 'TRIAGE' THEN ARRAY['ANALYSIS','DUPLICATE','DEFERRED','CANCELLED']
  WHEN 'ANALYSIS' THEN ARRAY['NEEDS_CLARIFICATION','READY_FOR_SPECIFICATION','BLOCKED','DEFERRED','CANCELLED']
  WHEN 'NEEDS_CLARIFICATION' THEN ARRAY['ANALYSIS','CANCELLED']
  WHEN 'READY_FOR_SPECIFICATION' THEN ARRAY['OWNER_REVIEW','RETURNED_FOR_REWORK','CANCELLED']
  WHEN 'OWNER_REVIEW' THEN ARRAY['APPROVED','RETURNED_FOR_REWORK','REJECTED','DEFERRED']
  WHEN 'APPROVED' THEN ARRAY['PLANNED','RETURNED_FOR_REWORK']
  WHEN 'PLANNED' THEN ARRAY['IMPLEMENTING','BLOCKED','CANCELLED']
  WHEN 'IMPLEMENTING' THEN ARRAY['TECHNICAL_VERIFICATION','BLOCKED','CANCELLED']
  WHEN 'TECHNICAL_VERIFICATION' THEN ARRAY['INDEPENDENT_REVIEW','RETURNED_FOR_REWORK','BLOCKED']
  WHEN 'INDEPENDENT_REVIEW' THEN ARRAY['OWNER_ACCEPTANCE','RETURNED_FOR_REWORK','BLOCKED']
  WHEN 'OWNER_ACCEPTANCE' THEN ARRAY['ACCEPTED','RETURNED_FOR_REWORK','DEFERRED']
  WHEN 'ACCEPTED' THEN ARRAY['CLOSED']
  WHEN 'DEFERRED' THEN ARRAY['TRIAGE','ANALYSIS','CANCELLED']
  WHEN 'BLOCKED' THEN ARRAY['ANALYSIS','PLANNED','IMPLEMENTING','CANCELLED']
  WHEN 'RETURNED_FOR_REWORK' THEN ARRAY['ANALYSIS','READY_FOR_SPECIFICATION','IMPLEMENTING','CANCELLED']
  ELSE ARRAY[]::text[] END;
 IF NOT NEW.status=ANY(allowed) THEN
  RAISE EXCEPTION 'Invalid request transition' USING ERRCODE='23514';
 END IF;
 IF NEW.status='APPROVED' AND NOT EXISTS (
   SELECT 1 FROM public.hub_requirement_approval a
    JOIN public.hub_requirement_version v ON v.id=a.requirement_version_id
    WHERE a.request_id=NEW.id AND a.org_id=NEW.org_id AND a.product_id=NEW.product_id
      AND v.version=(SELECT max(v2.version) FROM public.hub_requirement_version v2 WHERE v2.request_id=NEW.id)
 ) THEN RAISE EXCEPTION 'Latest approved requirement version required' USING ERRCODE='23514'; END IF;
 IF NEW.status='ACCEPTED' AND (
   EXISTS (SELECT 1 FROM public.hub_work_item w WHERE w.request_id=NEW.id AND w.status<>'DONE')
   OR NOT EXISTS (SELECT 1 FROM public.hub_owner_decision d
     WHERE d.request_id=NEW.id AND d.org_id=NEW.org_id AND d.product_id=NEW.product_id
       AND d.decision_type IN ('ACCEPT','ACCEPT_WITH_CONDITIONS'))
 ) THEN RAISE EXCEPTION 'Owner decision and completed work required' USING ERRCODE='23514'; END IF;
 NEW.version := OLD.version + 1;
 NEW.updated_at := clock_timestamp();
 RETURN NEW;
END $$;
CREATE TRIGGER hub_request_transition BEFORE UPDATE OF status ON hub_improvement_request
 FOR EACH ROW EXECUTE FUNCTION hub_request_transition_guard();
