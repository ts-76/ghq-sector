import type { GhqWsRepoConfig } from "../config/schema.js";

// Bound concurrent Git/rg processes and keep results in configuration order.
export async function mapRepositories<T>(
  repos: readonly GhqWsRepoConfig[],
  visit: (repo: GhqWsRepoConfig) => Promise<T>,
): Promise<T[]> {
  const results: T[] = [];
  const limit = 4;
  for (let start = 0; start < repos.length; start += limit) {
    // Do not release the workspace lease while other inspections are in flight.
    const batch = await Promise.allSettled(
      repos.slice(start, start + limit).map(visit),
    );
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      results.push(result.value);
    }
  }
  return results;
}
