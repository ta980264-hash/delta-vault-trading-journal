import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evaluateScreenshotCzt, type ScreenshotCandle } from "@/lib/screenshot-czt";

const { mockGetSupabaseClient, mockClient } = vi.hoisted(() => {
  const signalsQuery = {
    select: () => signalsQuery,
    eq: () => signalsQuery,
    order: () => signalsQuery,
    limit: () => Promise.resolve({ data: [], error: null }),
  };
  const client = {
    auth: {
      getSession: vi.fn(),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signOut: vi.fn(),
    },
    from: vi.fn(() => signalsQuery),
  };
  return { mockGetSupabaseClient: vi.fn(() => client), mockClient: client };
});

vi.mock("@/lib/supabase", () => ({
  getSupabaseClient: mockGetSupabaseClient,
  createEmailSignupClient: vi.fn(() => null),
}));

import { ScannerConsole } from "@/components/scanner-console";

function candles(): ScreenshotCandle[] {
  const rows: ScreenshotCandle[] = [];
  for (let index = 0; index < 39; index += 1) {
    const base = 3318 - index * 0.2;
    rows.push({ open: base, high: base + 1.1, low: base - 1.1, close: base - 0.25 });
  }
  rows.push({ open: 3310.2, high: 3313, low: 3307.8, close: 3312 });
  return rows;
}

function screenshotResponse() {
  const checkedAt = new Date();
  return {
    ...evaluateScreenshotCzt({
      read: {
        readable: true,
        symbol: "OANDA:XAUUSD",
        timeframe: "3m",
        price: 3312,
        candles: candles(),
        notes: [],
      },
      requestedTimeframe: "3M",
      now: checkedAt,
    }),
    attemptId: "11111111-1111-4111-8111-111111111111",
  };
}

function jsonResponse(data: unknown, status = 200) {
  return {
    ok: status < 400,
    status,
    json: async () => data,
  } as Response;
}

describe("Scanner console · 3M screenshot scan", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    mockClient.auth.getSession.mockResolvedValue({
      data: {
        session: {
          access_token: "token-1",
          user: { id: "user-1", email: "trader@example.com" },
        },
      },
      error: null,
    });
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/scanner/analyze") {
        if (init?.method === "POST") return jsonResponse(screenshotResponse());
        return jsonResponse({
          subscription: {
            active: true,
            status: "active",
            plan: "weekly",
            expiresAt: "2027-01-01T00:00:00.000Z",
          },
        });
      }
      return jsonResponse({}, 404);
    });
    vi.stubGlobal("fetch", fetchMock);
    Object.defineProperty(URL, "createObjectURL", {
      writable: true,
      value: vi.fn(() => "blob:preview"),
    });
    Object.defineProperty(URL, "revokeObjectURL", { writable: true, value: vi.fn() });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps automated scan off on 3M, runs a screenshot scan and requires price confirmation", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <ScannerConsole timeframe="3M" />
      </QueryClientProvider>,
    );

    expect(
      await screen.findByText(/Automated scan off · Screenshot scan available/i),
    ).toBeInTheDocument();
    const automated = screen.getByRole("button", { name: /automated scan/i });
    expect(automated).toBeDisabled();
    expect(screen.getAllByText(/AI vision reads the symbol, timeframe/i).length).toBeGreaterThan(0);

    await screen.findByText(/Active pass|Weekly pass/i);
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "xauusd-3m.png", {
      type: "image/png",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(document.querySelector(".scanner-run-button") as HTMLButtonElement);

    expect(
      await screen.findByRole("heading", { name: /confirm the ai-read price/i }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("BUY").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Screenshot estimate/i).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: /confirm read price to save/i })).toBeDisabled();

    const postCall = fetchMock.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === "POST",
    );
    expect(postCall).toBeTruthy();
    const headers = (postCall![1] as RequestInit).headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer token-1");
    const body = (postCall![1] as RequestInit).body as FormData;
    expect(JSON.parse(String(body.get("payload")))).toEqual({
      mode: "screenshot",
      timeframe: "3M",
      cvdBias: "neutral",
      language: "en",
    });
    expect((body.get("image") as File).name).toBe("xauusd-3m.png");

    const priceInput = screen.getByLabelText(/Latest price on your chart/i) as HTMLInputElement;
    expect(priceInput.value).toBe("3312");
    fireEvent.change(priceInput, { target: { value: "3312.40" } });
    fireEvent.click(screen.getByRole("button", { name: /confirm price/i }));

    expect(await screen.findByText("Price confirmed")).toBeInTheDocument();
    expect(screen.getByText(/confirmed 3,312\.40/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /save screenshot estimate to journal/i }),
    ).not.toBeDisabled();

    queryClient.clear();
  });
});
