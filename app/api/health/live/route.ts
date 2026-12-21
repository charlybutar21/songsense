export function GET(): Response {
  return Response.json(
    {
      status: "ok",
      service: "songsense",
      timestamp: new Date().toISOString(),
    },
    { status: 200 },
  );
}
