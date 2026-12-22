// Data export additions for tables only quickpay has (account-extras.js is shared with quickshop
// byte for byte). Secrets stay out: no invitation token hashes, no webhook bodies, no export files.

const rowsOf = (value) => (Array.isArray(value) ? value : []);

export async function quickpayExportExtras(db, userId) {
  const rows = rowsOf(await db.$queryRaw`
    SELECT jsonb_build_object(
      'teamMemberships', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('sellerId', m."sellerId", 'role', m."role", 'createdAt', m."createdAt") ORDER BY m."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."team_members" m WHERE m."userId" = ${userId}
      ),
      'teamMembers', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('userId', m."userId", 'role', m."role", 'permissions', m."permissions", 'createdAt', m."createdAt") ORDER BY m."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."team_members" m WHERE m."sellerId" = ${userId}
      ),
      'teamInvites', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', i."id", 'role', i."role", 'discordUsername', i."discordUsername", 'expiresAt', i."expiresAt",
          'acceptedAt', i."acceptedAt", 'revokedAt', i."revokedAt", 'createdAt', i."createdAt") ORDER BY i."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."team_invites" i WHERE i."sellerId" = ${userId}
      ),
      'teamActivity', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('action', e."action", 'actorId', e."actorId", 'targetUserId', e."targetUserId", 'detail', e."detail", 'createdAt', e."createdAt") ORDER BY e."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."team_events" e WHERE e."sellerId" = ${userId} OR e."actorId" = ${userId}
      ),
      'exportSchedules', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', s."id", 'kind', s."kind", 'frequency', s."frequency", 'scope', s."scope", 'timezone', s."timezone",
          'active', s."active", 'createdAt', s."createdAt") ORDER BY s."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."export_schedules" s WHERE s."sellerId" = ${userId}
      ),
      'webhookDeliveries', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('eventId', d."eventId", 'event', d."event", 'websiteId', d."websiteId", 'status', d."status",
          'attempts', d."attempts", 'createdAt', d."createdAt", 'deliveredAt', d."deliveredAt") ORDER BY d."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."webhook_deliveries" d WHERE d."sellerId" = ${userId}
      ),
      'customerNotes', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', n."id", 'sellerId', n."sellerId", 'customerKey', n."customerKey", 'body', n."body", 'createdAt', n."createdAt") ORDER BY n."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."customer_notes" n WHERE n."sellerId" = ${userId}
      ),
      'customerSegments', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('id', g."id", 'name', g."name", 'filters', g."filters", 'createdAt', g."createdAt") ORDER BY g."createdAt"), '[]'::jsonb)
        FROM "quicksystems"."customer_segments" g WHERE g."sellerId" = ${userId}
      ),
      'affiliateVisits', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('affiliateId', v."affiliateId", 'day', v."day", 'visits', v."visits") ORDER BY v."day"), '[]'::jsonb)
        FROM "quicksystems"."affiliate_visits" v WHERE v."sellerId" = ${userId}
      )
    ) AS "data"`);
  return rows[0]?.data ?? {};
}
