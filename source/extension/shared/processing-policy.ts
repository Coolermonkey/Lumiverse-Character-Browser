// Limits are per active profile (read tabs) and per user (provider requests).
export const processingPolicy = {
  readTabs: 2,
  requests: 4,
  browserIdleMs: 60_000,
  spareTabIdleMs: 30_000,
} as const;
