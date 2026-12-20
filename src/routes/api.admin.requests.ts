import { createFileRoute } from "@tanstack/react-router";
import { noStoreJson, requireSubscriptionAdmin } from "@/lib/subscription-admin.server";

export const Route = createFileRoute("/api/admin/requests")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authorization = await requireSubscriptionAdmin(request);
        if ("response" in authorization) return authorization.response;

        const { data: rows, error } = await authorization.admin.database
          .from("subscriptions")
          .select(
            "id,user_id,plan,status,price_cents,starts_at,expires_at,reviewed_at,reviewed_by,created_at",
          )
          .order("created_at", { ascending: false })
          .limit(250);
        if (error) return noStoreJson({ error: "Could not load subscription requests." }, 500);

        const userIds = [...new Set((rows ?? []).map((row) => row.user_id))];
        const { data: profiles, error: profileError } = userIds.length
          ? await authorization.admin.database.from("profiles").select("id,email").in("id", userIds)
          : { data: [], error: null };
        if (profileError) return noStoreJson({ error: "Could not load account details." }, 500);
        const emailById = new Map((profiles ?? []).map((profile) => [profile.id, profile.email]));
        return noStoreJson({
          requests: (rows ?? []).map((row) => ({
            ...row,
            email: emailById.get(row.user_id) ?? "Unlisted account",
          })),
        });
      },
    },
  },
});
