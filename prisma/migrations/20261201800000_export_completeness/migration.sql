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
        'orders', (SELECT coalesce(jsonb_agg(to_jsonb(o) - 'claimToken' ORDER BY o."createdAt"), '[]'::jsonb) FROM "orders" o WHERE o."shopId" = sh."id"),
        'promoCodes', (SELECT coalesce(jsonb_agg(to_jsonb(pc) ORDER BY pc."createdAt"), '[]'::jsonb) FROM "promo_codes" pc WHERE pc."shopId" = sh."id"),
        'vouchers', (SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY v."createdAt"), '[]'::jsonb) FROM "vouchers" v WHERE v."shopId" = sh."id"),
        'members', (SELECT coalesce(jsonb_agg(jsonb_build_object('userId', m."userId", 'invitedById', m."invitedById", 'createdAt', m."createdAt") ORDER BY m."createdAt"), '[]'::jsonb) FROM "shop_members" m WHERE m."shopId" = sh."id"),
        'invites', (SELECT coalesce(jsonb_agg(to_jsonb(i) - 'token' ORDER BY i."createdAt"), '[]'::jsonb) FROM "shop_invites" i WHERE i."shopId" = sh."id"),
        'motd', sh."motd"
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
    ),
    'legalAcceptances', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'app', la."app",
        'document', la."document",
        'version', la."version",
        'acceptedAt', la."acceptedAt"
      ) ORDER BY la."acceptedAt", la."id"), '[]'::jsonb)
      FROM "legal_acceptances" la WHERE la."userId" = p_user
    ),
    'themeDrafts', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', td."id",
        'slug', td."slug",
        'name', td."name",
        'status', td."status",
        'baseThemeId', td."baseThemeId",
        'data', td."data",
        'createdAt', td."createdAt",
        'updatedAt', td."updatedAt"
      ) ORDER BY td."createdAt", td."id"), '[]'::jsonb)
      FROM "theme_drafts" td WHERE td."ownerId" = p_user
    ),
    'themeSubmissions', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', ts."id",
        'draftId', ts."draftId",
        'slug', ts."slug",
        'version', ts."version",
        'status', ts."status",
        'validation', ts."validation",
        'snapshot', ts."snapshot",
        'prNumber', ts."prNumber",
        'prUrl', ts."prUrl",
        'prState', ts."prState",
        'prMergedAt', ts."prMergedAt",
        'headSha', ts."headSha",
        'branch', ts."branch",
        'forkFullName', ts."forkFullName",
        'lastSyncAt', ts."lastSyncAt",
        'lastError', ts."lastError",
        'reviewNote', ts."reviewNote",
        'reviewedAt', ts."reviewedAt",
        'publishMode', ts."publishMode",
        'publishedAt', ts."publishedAt",
        'createdAt', ts."createdAt",
        'updatedAt', ts."updatedAt"
      ) ORDER BY ts."createdAt", ts."id"), '[]'::jsonb)
      FROM "theme_submissions" ts WHERE ts."ownerId" = p_user
    ),
    'themeEvents', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'submissionId', te."submissionId",
        'draftId', te."draftId",
        'themeId', te."themeId",
        'actor', CASE WHEN te."actorId" = p_user THEN 'you' ELSE te."actorKind" END,
        'action', te."action",
        'detail', CASE WHEN te."actorId" = p_user OR te."actorKind" = 'system' THEN te."detail" ELSE te."detail" - 'adminSource' END,
        'createdAt', te."createdAt"
      ) ORDER BY te."createdAt", te."id"), '[]'::jsonb)
      FROM "theme_events" te
      WHERE te."actorId" = p_user
         OR te."submissionId" IN (SELECT ts."id" FROM "theme_submissions" ts WHERE ts."ownerId" = p_user)
    ),
    'adminAuditAboutYou', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'app', al."app",
        'action', al."action",
        'targetType', al."targetType",
        'detail', al."detail",
        'createdAt', al."createdAt"
      ) ORDER BY al."createdAt", al."id"), '[]'::jsonb)
      FROM "admin_audit_log" al
      WHERE al."targetType" = 'user' AND al."targetId" = p_user
    ),
    'githubConnection', (
      SELECT jsonb_build_object(
        'login', gc."githubLogin",
        'scopes', gc."scopes",
        'createdAt', gc."createdAt",
        'revokedAt', gc."revokedAt"
      )
      FROM "github_connections" gc WHERE gc."userId" = p_user
    )
  );
END $$;
