export function localDemoServices() {
  const development = process.env.NODE_ENV === "development";
  const origin = process.env.PUBLIC_APP_URL;
  const localOrigin =
    development && process.env.META_APP_ID && process.env.META_APP_SECRET &&
    origin && /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ? origin
      : undefined;
  return { localOrigin, recordingEnabled: development && !!process.env.GROQ_API_KEY?.trim() };
}
