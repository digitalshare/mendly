// Tiny gate for the legacy /api/public/* test routes. They bypassed auth and
// took a free-text user_id for the early backend slice. Now that the UI calls
// authenticated server functions, they're off by default. Set
// `ENABLE_TEST_ROUTES=1` in the env to re-enable for debugging.

export function testRoutesEnabled(): boolean {
  return process.env.ENABLE_TEST_ROUTES === "1";
}

export function disabledResponse(): Response {
  return new Response(
    JSON.stringify({
      ok: false,
      error:
        "This route is disabled. The app uses authenticated server functions now. " +
        "Set ENABLE_TEST_ROUTES=1 to enable.",
    }),
    { status: 404, headers: { "content-type": "application/json" } },
  );
}
