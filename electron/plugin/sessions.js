// Server-only integration point. Deployments without an identity provider
// can use the public catalogue without granting access to any account.
export async function resolveSession(userId) {
  return null;
}
