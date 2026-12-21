import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { noStoreJson, requireSubscriptionAdmin } from "@/lib/subscription-admin.server";

const actionSchema = z
  .object({
    operation: z.enum(["grant", "approve", "revoke", "reject"]),
    targetUserId: z.string().uuid(),
    plan: z.enum(["weekly", "monthly"]).optional(),
    days: z.number().int().min(1).max(3650).optional(),
    expiresAt: z.iso.datetime().optional(),
    subscriptionId: z.string().uuid().optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.operation === "grant") {
      if (!input.plan || (input.days === undefined) === (input.expiresAt === undefined)) {
        context.addIssue({ code: "custom", message: "Choose a plan and one expiry option." });
      }
    } else if (input.operation === "approve") {
      if (!input.plan || !input.subscriptionId) {
        context.addIssue({ code: "custom", message: "A plan and pending request are required." });
      }
    } else if (input.operation === "reject" && !input.subscriptionId) {
      context.addIssue({ code: "custom", message: "A pending request is required." });
    }
  });

type SubscriptionRecord = {
  id: string;
  user_id: string;
  plan: "weekly" | "monthly";
  status: "pending" | "active" | "rejected" | "revoked" | "expired";
  price_cents: number;
  request_note: string | null;
  created_at: string;
  starts_at: string | null;
  expires_at: string | null;
};

type JournalRecord = { user_id: string; traded_at: string };

function currentUtcStreak(days: Set<string>, now = new Date()): number {
  const cursor = new Date(`${now.toISOString().slice(0, 10)}T00:00:00.000Z`);
  if (!days.has(cursor.toISOString().slice(0, 10))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let streak = 0;
  while (days.has(cursor.toISOString().slice(0, 10))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

export const Route = createFileRoute("/api/admin/subscriptions")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const authorization = await requireSubscriptionAdmin(request);
        if ("response" in authorization) return authorization.response;
        const database = authorization.admin.database;

        const authUsers = [];
        for (let page = 1; page <= 100; page += 1) {
          const { data, error } = await database.auth.admin.listUsers({ page, perPage: 1000 });
          if (error) return noStoreJson({ error: "Could not load the user directory." }, 500);
          authUsers.push(...data.users);
          if (data.users.length < 1000) break;
          if (page === 100)
            return noStoreJson({ error: "Directory exceeds the supported page limit." }, 503);
        }

        const subscriptionRecords: SubscriptionRecord[] = [];
        for (let page = 0; page < 250; page += 1) {
          const from = page * 1000;
          const { data, error } = await database
            .from("subscriptions")
            .select(
              "id,user_id,plan,status,price_cents,request_note,created_at,starts_at,expires_at",
            )
            .order("created_at", { ascending: false })
            .range(from, from + 999);
          if (error) return noStoreJson({ error: "Could not load subscription records." }, 500);
          subscriptionRecords.push(...((data ?? []) as SubscriptionRecord[]));
          if ((data ?? []).length < 1000) break;
          if (page === 249)
            return noStoreJson(
              { error: "Subscription history exceeds the supported page limit." },
              503,
            );
        }

        const journalRecords: JournalRecord[] = [];
        for (let page = 0; page < 250; page += 1) {
          const from = page * 1000;
          const { data, error } = await database
            .from("journal_trades")
            .select("user_id,traded_at")
            .order("traded_at", { ascending: false })
            .range(from, from + 999);
          if (error) return noStoreJson({ error: "Could not load journal totals." }, 500);
          journalRecords.push(...((data ?? []) as JournalRecord[]));
          if ((data ?? []).length < 1000) break;
          if (page === 249)
            return noStoreJson({ error: "Journal history exceeds the supported page limit." }, 503);
        }

        const { data: auditLogs, error: auditError } = await database
          .from("admin_audit_logs")
          .select("id,admin_email,target_user_id,action,plan,new_expiry,created_at")
          .order("created_at", { ascending: false })
          .limit(20);
        if (auditError) return noStoreJson({ error: "Could not load the admin audit log." }, 500);

        const recordsByUser = new Map<string, SubscriptionRecord[]>();
        for (const record of subscriptionRecords) {
          const records = recordsByUser.get(record.user_id) ?? [];
          records.push(record);
          recordsByUser.set(record.user_id, records);
        }

        const journalByUser = new Map<string, { count: number; days: Set<string> }>();
        for (const trade of journalRecords) {
          const metric = journalByUser.get(trade.user_id) ?? { count: 0, days: new Set<string>() };
          metric.count += 1;
          metric.days.add(new Date(trade.traded_at).toISOString().slice(0, 10));
          journalByUser.set(trade.user_id, metric);
        }

        const now = Date.now();
        const users = authUsers.map((authUser) => {
          const records = recordsByUser.get(authUser.id) ?? [];
          const active = records.find(
            (record) =>
              record.status === "active" &&
              record.expires_at &&
              Date.parse(record.expires_at) > now,
          );
          const pending = records.filter((record) => record.status === "pending");
          const expired = records.find(
            (record) =>
              record.status === "expired" ||
              (record.status === "active" &&
                record.expires_at &&
                Date.parse(record.expires_at) <= now),
          );
          const state = active
            ? "active"
            : pending.length
              ? "pending"
              : expired
                ? "expired"
                : "free";
          const journal = journalByUser.get(authUser.id);
          const latestNote =
            records.find((record) => record.request_note?.trim())?.request_note ?? null;
          return {
            id: authUser.id,
            email: authUser.email ?? "Unlisted account",
            createdAt: authUser.created_at,
            state,
            currentPlan: active?.plan ?? null,
            expiresAt: active?.expires_at ?? null,
            tradeCount: journal?.count ?? 0,
            currentStreak: journal ? currentUtcStreak(journal.days) : 0,
            telegramNote: latestNote,
            pendingRequests: pending.map((record) => record),
          };
        });

        const activeUsers = users.filter((user) => user.state === "active");
        const pendingCount = users.reduce((total, user) => total + user.pendingRequests.length, 0);
        return noStoreJson({
          users,
          auditLogs: auditLogs ?? [],
          summary: {
            totalUsers: users.length,
            activeWeekly: activeUsers.filter((user) => user.currentPlan === "weekly").length,
            activeMonthly: activeUsers.filter((user) => user.currentPlan === "monthly").length,
            pendingRequests: pendingCount,
          },
        });
      },
      POST: async ({ request }) => {
        const authorization = await requireSubscriptionAdmin(request);
        if ("response" in authorization) return authorization.response;

        let input: z.infer<typeof actionSchema>;
        try {
          const contentLength = Number(request.headers.get("content-length") ?? 0);
          if (contentLength > 2_048) return noStoreJson({ error: "Request is too large." }, 413);
          input = actionSchema.parse(await request.json());
        } catch {
          return noStoreJson({ error: "Invalid subscription action." }, 400);
        }

        const { data, error } = await authorization.admin.database.rpc(
          "admin_manage_subscription",
          {
            p_admin_user_id: authorization.admin.user.id,
            p_target_user_id: input.targetUserId,
            p_operation: input.operation,
            p_plan: input.plan ?? null,
            p_days: input.days ?? null,
            p_expires_at: input.expiresAt ?? null,
            p_subscription_id: input.subscriptionId ?? null,
          },
        );
        if (error) {
          const message = error.message.toLowerCase();
          if (message.includes("not found") || message.includes("no active subscription")) {
            return noStoreJson(
              { error: "The account or subscription changed. Refresh and try again." },
              409,
            );
          }
          if (message.includes("invalid") || message.includes("must be between")) {
            return noStoreJson({ error: "Check the plan and expiry values and try again." }, 400);
          }
          return noStoreJson({ error: "The subscription could not be updated." }, 500);
        }
        return noStoreJson({ result: data });
      },
    },
  },
});
