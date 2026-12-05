ALTER TABLE "quicksystems"."users"
  ADD COLUMN IF NOT EXISTS "deletionRequestedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "stripeSubscriptionStatus" TEXT;

ALTER TABLE "quicksystems"."sessions"
  ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ(6);

UPDATE "quicksystems"."sessions"
  SET "createdAt" = to_timestamp(0)
  WHERE "createdAt" IS NULL;

ALTER TABLE "quicksystems"."sessions"
  ALTER COLUMN "createdAt" SET DEFAULT now();

ALTER TABLE "quicksystems"."sessions"
  ALTER COLUMN "createdAt" SET NOT NULL;

CREATE TABLE IF NOT EXISTS "quicksystems"."account_deletions" (
  "id" TEXT NOT NULL DEFAULT ('adel_'::text || substr(md5(((random())::text || (clock_timestamp())::text)), 1, 16)),
  "userId" TEXT NOT NULL,
  "requestedVia" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'requested',
  "blockers" JSONB,
  "discordRevoked" JSONB,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3),
  CONSTRAINT "account_deletions_pkey" PRIMARY KEY ("id")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'account_deletions_requestedVia_check'
      AND conrelid = '"quicksystems"."account_deletions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."account_deletions"
      ADD CONSTRAINT "account_deletions_requestedVia_check"
      CHECK ("requestedVia" IN ('quickpay', 'quickshop'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'account_deletions_status_check'
      AND conrelid = '"quicksystems"."account_deletions"'::regclass
  ) THEN
    ALTER TABLE "quicksystems"."account_deletions"
      ADD CONSTRAINT "account_deletions_status_check"
      CHECK ("status" IN ('requested', 'completed', 'failed'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "account_deletions_active_user_key"
  ON "quicksystems"."account_deletions"("userId") WHERE "status" <> 'failed';
CREATE INDEX IF NOT EXISTS "account_deletions_userId_createdAt_idx"
  ON "quicksystems"."account_deletions"("userId", "createdAt");

CREATE OR REPLACE FUNCTION "quicksystems"."users_block_delete"() RETURNS trigger
LANGUAGE plpgsql SET search_path = quicksystems, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'users rows are never deleted, call quicksystems.account_deletion_execute instead';
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'users_block_delete'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "users_block_delete"
      BEFORE DELETE ON "quicksystems"."users"
      FOR EACH ROW EXECUTE FUNCTION "quicksystems"."users_block_delete"();
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgname = 'users_block_truncate'
      AND tgrelid = '"quicksystems"."users"'::regclass
  ) THEN
    CREATE TRIGGER "users_block_truncate"
      BEFORE TRUNCATE ON "quicksystems"."users"
      FOR EACH STATEMENT EXECUTE FUNCTION "quicksystems"."users_block_delete"();
  END IF;
END $$;

CREATE OR REPLACE FUNCTION "quicksystems"."account_deletion_blockers"(p_user text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = quicksystems, pg_temp AS $$
DECLARE
  v_blockers jsonb := '[]'::jsonb;
  v_items jsonb;
  v_count integer;
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', g."id", 'name', g."name") ORDER BY g."id"), '[]'::jsonb)
    INTO v_items
    FROM "guilds" g
    WHERE g."ownerId" = p_user AND g."botAdded";
  IF jsonb_array_length(v_items) > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'guild_payouts', 'items', v_items));
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', s."id", 'name', s."name") ORDER BY s."id"), '[]'::jsonb)
    INTO v_items
    FROM "shops" s
    WHERE s."ownerId" = p_user;
  IF jsonb_array_length(v_items) > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'shops', 'items', v_items));
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object('id', w."id", 'domain', w."domain") ORDER BY w."id"), '[]'::jsonb)
    INTO v_items
    FROM "websites" w
    WHERE w."ownerId" = p_user AND w."subscribed" AND w."subscriptionId" IS NOT NULL;
  IF jsonb_array_length(v_items) > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'website_subscriptions', 'items', v_items));
  END IF;

  IF EXISTS (
    SELECT 1 FROM "users" u
    WHERE u."id" = p_user
      AND u."stripeSubscriptionId" IS NOT NULL
      AND (
        u."accountType" = 'PRO'
        OR u."stripeSubscriptionStatus" IS NULL
        OR u."stripeSubscriptionStatus" NOT IN ('canceled', 'incomplete_expired')
      )
  ) THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'pro_subscription'));
  END IF;

  SELECT count(*) INTO v_count
    FROM "sales" s
    WHERE s."sellerId" = p_user AND s."disputeId" IS NOT NULL AND s."disputeClosedAt" IS NULL;
  IF v_count > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'open_disputes', 'count', v_count));
  END IF;

  SELECT count(*) INTO v_count
    FROM "withdrawals" w
    WHERE w."userId" = p_user AND w."status" = 'PENDING';
  IF v_count > 0 THEN
    v_blockers := v_blockers || jsonb_build_array(jsonb_build_object('code', 'pending_withdrawals', 'count', v_count));
  END IF;

  RETURN v_blockers;
END $$;

CREATE OR REPLACE FUNCTION "quicksystems"."account_deletion_execute"(p_user text, p_via text, p_discord jsonb DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path = quicksystems, pg_temp AS $$
DECLARE
  v_now timestamp(3) := timezone('utc', now());
  v_user "users"%ROWTYPE;
  v_blockers jsonb;
  v_deletion text;
  v_discord_ids text[];
  v_removed jsonb := '{}'::jsonb;
  v_count integer;
  v_live boolean;
  v_server text;
  r record;
BEGIN
  IF p_via IS NULL OR p_via NOT IN ('quickpay', 'quickshop') THEN
    RAISE EXCEPTION 'unknown deletion origin %', p_via USING ERRCODE = 'invalid_parameter_value';
  END IF;

  SELECT * INTO v_user FROM "users" WHERE "id" = p_user FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'not_found');
  END IF;
  IF v_user."deletedAt" IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_deleted', 'deletedAt', v_user."deletedAt");
  END IF;

  PERFORM 1 FROM "guilds" WHERE "ownerId" = p_user OR "pendingOwnerId" = p_user FOR UPDATE;
  PERFORM 1 FROM "shops" WHERE "ownerId" = p_user FOR UPDATE;
  PERFORM 1 FROM "withdrawals" WHERE "userId" = p_user AND "status" = 'PENDING' FOR UPDATE;

  v_blockers := "quicksystems"."account_deletion_blockers"(p_user);
  IF jsonb_array_length(v_blockers) > 0 THEN
    RETURN jsonb_build_object('status', 'blocked', 'blockers', v_blockers);
  END IF;

  INSERT INTO "account_deletions" ("userId", "requestedVia", "status", "blockers", "discordRevoked", "createdAt")
    VALUES (p_user, p_via, 'requested', '[]'::jsonb, p_discord, v_now)
    RETURNING "id" INTO v_deletion;

  SELECT coalesce(array_agg(a."providerAccountId"), ARRAY[]::text[])
    INTO v_discord_ids
    FROM "accounts" a
    WHERE a."userId" = p_user AND a."provider" = 'discord';

  FOR r IN
    SELECT g."id", g."name", g."ownerId", g."pendingOwnerAt"
    FROM "guilds" g
    WHERE g."pendingOwnerId" = p_user
    ORDER BY g."id"
  LOOP
    v_live := r."pendingOwnerAt" IS NOT NULL AND r."pendingOwnerAt" > v_now - interval '7 days';
    v_server := coalesce(r."name", '');
    v_server := regexp_replace(v_server, '<[@#][!&]?[0-9]+>', '', 'g');
    v_server := regexp_replace(v_server, '(https?://|www[.])[^[:space:]]+', '', 'gi');
    v_server := regexp_replace(v_server, '[[:alnum:]_-]+([.][[:alnum:]_-]+)*[.][[:alpha:]]{2,}(/[^[:space:]]*)?', '', 'g');
    v_server := regexp_replace(v_server, '[][@<>()`*_~|\\]', '', 'g');
    v_server := left(btrim(regexp_replace(v_server, '[[:space:]]+', ' ', 'g')), 100);
    IF v_server = '' THEN
      v_server := 'your Discord server';
    END IF;
    INSERT INTO "guild_payout_events" ("guildId", "action", "actorId", "fromUserId", "toUserId", "createdAt")
      VALUES (
        r."id",
        CASE WHEN v_live THEN 'decline' ELSE 'expire' END,
        CASE WHEN v_live THEN p_user END,
        r."ownerId",
        p_user,
        v_now
      );
    IF r."ownerId" IS NOT NULL THEN
      INSERT INTO "user_notices" ("discordUserId", "kind", "title", "body", "createdAt")
      SELECT
        a."providerAccountId",
        CASE WHEN v_live THEN 'payouts_offer_declined' ELSE 'payouts_offer_expired' END,
        CASE WHEN v_live THEN 'Handover declined' ELSE 'Handover expired' END,
        CASE WHEN v_live
          THEN 'Your payout handover for ' || v_server || ' was declined. Payouts keep going to you.'
          ELSE 'Your payout handover for ' || v_server || ' expired before it was accepted. Payouts keep going to you.'
        END,
        v_now
      FROM "accounts" a
      WHERE a."userId" = r."ownerId" AND a."provider" = 'discord';
    END IF;
  END LOOP;

  UPDATE "guilds"
    SET "pendingOwnerId" = NULL, "pendingOwnerAt" = NULL, "updatedAt" = v_now
    WHERE "pendingOwnerId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('handovers', v_count);

  INSERT INTO "guild_payout_events" ("guildId", "action", "actorId", "fromUserId", "toUserId", "createdAt")
    SELECT g."id", 'release', p_user, p_user, NULL, v_now
    FROM "guilds" g
    WHERE g."ownerId" = p_user AND NOT g."botAdded"
    ORDER BY g."id";

  UPDATE "guilds"
    SET "ownerId" = NULL,
        "previousOwnerId" = p_user,
        "ownerChangedAt" = v_now,
        "pendingOwnerId" = NULL,
        "pendingOwnerAt" = NULL,
        "updatedAt" = v_now
    WHERE "ownerId" = p_user AND NOT "botAdded";
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('payoutsReleased', v_count);

  DELETE FROM "sessions" WHERE "userId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('sessions', v_count);

  DELETE FROM "accounts" WHERE "userId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('accounts', v_count);

  DELETE FROM "credentials" WHERE "userId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('credentials', v_count);

  DELETE FROM "verification_tokens" WHERE lower("identifier") = lower(v_user."email");
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('verificationTokens', v_count);

  DELETE FROM "shop_members" WHERE "userId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('shopMemberships', v_count);

  DELETE FROM "shop_invites"
    WHERE (v_user."email" IS NOT NULL AND lower("email") = lower(v_user."email"))
       OR (v_user."discordUsername" IS NOT NULL AND lower("discordUsername") = lower(v_user."discordUsername"))
       OR "discordUserId" = ANY (v_discord_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('shopInvites', v_count);

  DELETE FROM "user_notices" WHERE "discordUserId" = ANY (v_discord_ids);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('notices', v_count);

  DELETE FROM "rate_limits" WHERE "key" = ANY (ARRAY[
    'account-deletion:' || p_user,
    'account-export:' || p_user,
    'upload:' || p_user,
    'shop-invite:' || p_user,
    'stripe-scan:' || p_user,
    'redeliver:user:' || p_user,
    'webhook-test:user:' || p_user,
    'payouts:offer:user:' || p_user,
    'payouts:cancel:user:' || p_user
  ]);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('rateLimits', v_count);

  UPDATE "checkout_buttons" b
    SET "redirectUrl" = NULL, "updatedAt" = v_now
    FROM "websites" w
    WHERE b."websiteId" = w."id" AND w."ownerId" = p_user AND b."redirectUrl" IS NOT NULL;

  UPDATE "websites"
    SET "domain" = 'deleted-' || "id" || '.invalid',
        "redirectUrl" = NULL,
        "webhookUrl" = NULL,
        "webhookSecret" = NULL,
        "updatedAt" = v_now
    WHERE "ownerId" = p_user;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_removed := v_removed || jsonb_build_object('websitesScrubbed', v_count);

  UPDATE "users"
    SET "name" = NULL,
        "email" = 'deleted+' || "id" || '@deleted.invalid',
        "image" = NULL,
        "emailVerified" = NULL,
        "discordUsername" = NULL,
        "deleteToken" = NULL,
        "deletionRequestedAt" = coalesce("deletionRequestedAt", v_now),
        "deletedAt" = v_now,
        "updatedAt" = v_now
    WHERE "id" = p_user;

  UPDATE "account_deletions"
    SET "status" = 'completed', "completedAt" = v_now
    WHERE "id" = v_deletion;

  RETURN jsonb_build_object('status', 'ok', 'deletionId', v_deletion, 'deletedAt', v_now, 'removed', v_removed);
END $$;

CREATE OR REPLACE FUNCTION "quicksystems"."account_deletion_record_failure"(p_user text, p_via text, p_error text, p_discord jsonb DEFAULT NULL)
RETURNS text
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = quicksystems, pg_temp AS $$
  INSERT INTO "account_deletions" ("userId", "requestedVia", "status", "discordRevoked", "error", "createdAt")
  VALUES (p_user, p_via, 'failed', p_discord, left(coalesce(p_error, 'unknown error'), 500), timezone('utc', now()))
  RETURNING "id"
$$;

CREATE OR REPLACE FUNCTION "quicksystems"."account_data_export"(p_user text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = quicksystems, pg_temp AS $$
DECLARE
  v_user "users"%ROWTYPE;
  v_discord_ids text[];
BEGIN
  SELECT * INTO v_user FROM "users" WHERE "id" = p_user;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT coalesce(array_agg(a."providerAccountId"), ARRAY[]::text[])
    INTO v_discord_ids
    FROM "accounts" a
    WHERE a."userId" = p_user AND a."provider" = 'discord';

  RETURN jsonb_build_object(
    'account', to_jsonb(v_user) - 'deleteToken',
    'linkedAccounts', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'provider', a."provider",
        'providerAccountId', a."providerAccountId",
        'scope', a."scope",
        'expiresAt', a."expires_at"
      ) ORDER BY a."provider", a."providerAccountId"), '[]'::jsonb)
      FROM "accounts" a WHERE a."userId" = p_user
    ),
    'sessions', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('createdAt', s."createdAt", 'expires', s."expires") ORDER BY s."createdAt"), '[]'::jsonb)
      FROM "sessions" s WHERE s."userId" = p_user
    ),
    'credentials', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', c."id", 'label', c."label", 'createdAt', c."createdAt", 'lastUsedAt', c."lastUsedAt"
      ) ORDER BY c."createdAt"), '[]'::jsonb)
      FROM "credentials" c WHERE c."userId" = p_user
    ),
    'withdrawals', (
      SELECT coalesce(jsonb_agg(to_jsonb(w) ORDER BY w."createdAt"), '[]'::jsonb)
      FROM "withdrawals" w WHERE w."userId" = p_user
    ),
    'shops', (
      SELECT coalesce(jsonb_agg(to_jsonb(sh) || jsonb_build_object(
        'products', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p."createdAt"), '[]'::jsonb) FROM "products" p WHERE p."shopId" = sh."id"),
        'categories', (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c."position", c."createdAt"), '[]'::jsonb) FROM "categories" c WHERE c."shopId" = sh."id"),
        'orders', (SELECT coalesce(jsonb_agg(to_jsonb(o) ORDER BY o."createdAt"), '[]'::jsonb) FROM "orders" o WHERE o."shopId" = sh."id"),
        'promoCodes', (SELECT coalesce(jsonb_agg(to_jsonb(pc) ORDER BY pc."createdAt"), '[]'::jsonb) FROM "promo_codes" pc WHERE pc."shopId" = sh."id"),
        'vouchers', (SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v."createdAt"), '[]'::jsonb) FROM "vouchers" v WHERE v."shopId" = sh."id"),
        'members', (SELECT coalesce(jsonb_agg(jsonb_build_object('userId', m."userId", 'invitedById', m."invitedById", 'createdAt', m."createdAt") ORDER BY m."createdAt"), '[]'::jsonb) FROM "shop_members" m WHERE m."shopId" = sh."id"),
        'invites', (SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token' ORDER BY i."createdAt"), '[]'::jsonb) FROM "shop_invites" i WHERE i."shopId" = sh."id")
      ) ORDER BY sh."createdAt"), '[]'::jsonb)
      FROM "shops" sh WHERE sh."ownerId" = p_user
    ),
    'shopMemberships', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('shopId', m."shopId", 'shopName', sh."name", 'createdAt', m."createdAt") ORDER BY m."createdAt"), '[]'::jsonb)
      FROM "shop_members" m JOIN "shops" sh ON sh."id" = m."shopId"
      WHERE m."userId" = p_user
    ),
    'shopInvitesReceived', (
      SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token' ORDER BY i."createdAt"), '[]'::jsonb)
      FROM "shop_invites" i
      WHERE lower(i."email") = lower(v_user."email")
         OR (v_user."discordUsername" IS NOT NULL AND lower(i."discordUsername") = lower(v_user."discordUsername"))
         OR i."discordUserId" = ANY (v_discord_ids)
    ),
    'shopInvitesSent', (
      SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token' ORDER BY i."createdAt"), '[]'::jsonb)
      FROM "shop_invites" i WHERE i."invitedById" = p_user
    ),
    'guilds', (
      SELECT coalesce(jsonb_agg((to_jsonb(g) - 'webhookUrl') || jsonb_build_object(
        'products', (SELECT coalesce(jsonb_agg(to_jsonb(gp) ORDER BY gp."createdAt"), '[]'::jsonb) FROM "guild_products" gp WHERE gp."guildId" = g."id"),
        'discountCodes', (SELECT coalesce(jsonb_agg(to_jsonb(dc) ORDER BY dc."createdAt"), '[]'::jsonb) FROM "discount_codes" dc WHERE dc."guildId" = g."id")
      ) ORDER BY g."id"), '[]'::jsonb)
      FROM "guilds" g WHERE g."ownerId" = p_user
    ),
    'guildHandovers', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'guildId', g."id",
        'name', g."name",
        'pendingForYou', g."pendingOwnerId" = p_user,
        'previousOwner', g."previousOwnerId" = p_user,
        'pendingOwnerAt', g."pendingOwnerAt",
        'ownerChangedAt', g."ownerChangedAt"
      ) ORDER BY g."id"), '[]'::jsonb)
      FROM "guilds" g WHERE g."pendingOwnerId" = p_user OR g."previousOwnerId" = p_user
    ),
    'payoutEvents', (
      SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e."createdAt", e."id"), '[]'::jsonb)
      FROM "guild_payout_events" e
      WHERE e."actorId" = p_user OR e."fromUserId" = p_user OR e."toUserId" = p_user
    ),
    'websites', (
      SELECT coalesce(jsonb_agg((to_jsonb(w) - 'webhookSecret') || jsonb_build_object(
        'buttons', (SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b."createdAt"), '[]'::jsonb) FROM "checkout_buttons" b WHERE b."websiteId" = w."id")
      ) ORDER BY w."createdAt"), '[]'::jsonb)
      FROM "websites" w WHERE w."ownerId" = p_user
    ),
    'sales', (
      SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s."createdAt"), '[]'::jsonb)
      FROM "sales" s WHERE s."sellerId" = p_user
    ),
    'purchases', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', s."id",
        'guildId', s."guildId",
        'itemName', s."itemName",
        'amount', s."amount",
        'currency', s."currency",
        'delivered', s."delivered",
        'deliveredAt', s."deliveredAt",
        'deliveryCode', CASE
          WHEN s."refundedAt" IS NULL
            AND s."disputeOutcome" IS DISTINCT FROM 'lost'
            AND NOT (s."disputeId" IS NOT NULL AND s."disputeClosedAt" IS NULL)
          THEN s."deliveryCode"
        END,
        'roleExpiresAt', s."roleExpiresAt",
        'refundedAt', s."refundedAt",
        'createdAt', s."createdAt"
      ) ORDER BY s."createdAt"), '[]'::jsonb)
      FROM "sales" s WHERE s."discordUserId" = ANY (v_discord_ids)
    ),
    'storePurchases', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', o."id",
        'shopId', o."shopId",
        'productName', o."productName",
        'items', o."items",
        'price', o."price",
        'currency', o."currency",
        'nickname', o."nickname",
        'delivered', o."delivered",
        'createdAt', o."createdAt"
      ) ORDER BY o."createdAt"), '[]'::jsonb)
      FROM "orders" o WHERE lower(o."customerEmail") = lower(v_user."email")
    ),
    'payLinks', (
      SELECT coalesce(jsonb_agg(to_jsonb(pl) - 'url' ORDER BY pl."createdAt"), '[]'::jsonb)
      FROM "pay_links" pl
      WHERE pl."sellerId" = p_user OR pl."discordUserId" = ANY (v_discord_ids)
    ),
    'notices', (
      SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n."createdAt"), '[]'::jsonb)
      FROM "user_notices" n WHERE n."discordUserId" = ANY (v_discord_ids)
    ),
    'deletions', (
      SELECT coalesce(jsonb_agg(to_jsonb(d) ORDER BY d."createdAt"), '[]'::jsonb)
      FROM "account_deletions" d WHERE d."userId" = p_user
    )
  );
END $$;
