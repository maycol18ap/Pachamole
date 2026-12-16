export function getSupabaseStorageCredentials(env, projectRef) {
  const { SUPABASE_MEDIA_URL: origin, SUPABASE_MEDIA_SECRET_KEY: key } = env;
  const match = /^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/.exec(origin ?? "");
  if (!match || (projectRef && match[1] !== projectRef) || !/^sb_secret_[a-zA-Z0-9_-]+$/.test(key ?? "")) {
    return null;
  }
  return { origin, key };
}
