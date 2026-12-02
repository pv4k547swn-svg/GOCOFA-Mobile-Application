export async function getOfflineDatabase(): Promise<never> {
  throw new Error('Persistent offline storage is unavailable in this browser.');
}
