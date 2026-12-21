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
          .select("id,user_id,plan,status")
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
        const operation = isApproval ? "approve" : input.action;
        const expectedStatus = input.action === "revoke" ? "active" : "pending";
        if (existing.status !== expectedStatus) {
          return noStoreJson(
            { error: "This request has already been reviewed or is no longer active." },
            409,
          );
        }

        const { data, error } = await authorization.admin.database.rpc(
          "admin_manage_subscription",
          {
            p_admin_user_id: authorization.admin.user.id,
            p_target_user_id: existing.user_id,
            p_operation: operation,
            p_plan: existing.plan,
            p_days: null,
            p_expires_at: null,
            p_subscription_id: existing.id,
          },
        );
        if (error) {
          const message = error.message.toLowerCase();
          if (message.includes("not found") || message.includes("no active subscription")) {
            return noStoreJson({ error: "This request changed. Refresh and try again." }, 409);
          }
          return noStoreJson({ error: "Could not update this request." }, 500);
        }
        return noStoreJson({ request: data });
      },
    },
  },
});
