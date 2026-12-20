import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { noStoreJson, requireSubscriptionAdmin } from "@/lib/subscription-admin.server";

const actionSchema = z
  .object({
    subscriptionId: z.string().uuid(),
    action: z.enum(["approve-weekly", "approve-monthly", "reject", "revoke"]),
  })
  .strict();

export const Route = createFileRoute("/api/admin/action")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = await requireSubscriptionAdmin(request);
        if ("response" in authorization) return authorization.response;

        let input: z.infer<typeof actionSchema>;
        try {
          const contentLength = Number(request.headers.get("content-length") ?? 0);
          if (contentLength > 2_048) return noStoreJson({ error: "Request is too large." }, 413);
          input = actionSchema.parse(await request.json());
        } catch {
          return noStoreJson({ error: "Invalid moderation request." }, 400);
        }

        const { data: existing, error: readError } = await authorization.admin.database
          .from("subscriptions")
          .select("id,plan,status")
          .eq("id", input.subscriptionId)
          .maybeSingle();
        if (readError) return noStoreJson({ error: "Could not load this request." }, 500);
        if (!existing) return noStoreJson({ error: "Request not found." }, 404);

        const isApproval = input.action === "approve-weekly" || input.action === "approve-monthly";
        const expectedPlan = input.action === "approve-weekly" ? "weekly" : "monthly";
        if (isApproval && existing.plan !== expectedPlan) {
          return noStoreJson(
            { error: "The approval period does not match the selected plan." },
            400,
          );
        }
        const expectedStatus = input.action === "revoke" ? "active" : "pending";
        if (existing.status !== expectedStatus) {
          return noStoreJson(
            { error: "This request has already been reviewed or is no longer active." },
            409,
          );
        }

        const now = new Date();
        const update = isApproval
          ? {
              status: "active" as const,
              starts_at: now.toISOString(),
              expires_at: new Date(
                now.getTime() + (expectedPlan === "weekly" ? 7 : 30) * 86_400_000,
              ).toISOString(),
              reviewed_at: now.toISOString(),
              reviewed_by: authorization.admin.user.id,
            }
          : {
              status: input.action === "revoke" ? ("revoked" as const) : ("rejected" as const),
              reviewed_at: now.toISOString(),
              reviewed_by: authorization.admin.user.id,
            };
        const { data: updated, error: updateError } = await authorization.admin.database
          .from("subscriptions")
          .update(update)
          .eq("id", input.subscriptionId)
          .eq("status", expectedStatus)
          .select("id,status,starts_at,expires_at")
          .maybeSingle();
        if (updateError) return noStoreJson({ error: "Could not update this request." }, 500);
        if (!updated)
          return noStoreJson(
            { error: "This request was updated elsewhere. Refresh and try again." },
            409,
          );
        return noStoreJson({ request: updated });
      },
    },
  },
});
