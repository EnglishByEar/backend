import { z } from "zod";

const SUPPORTED_TIME_ZONES = new Set<string>([
  ...Intl.supportedValuesOf("timeZone"),
  "UTC",
]);

export const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

// IANA name such as "Europe/Berlin". Decides where one "day" starts and ends.
export const statsQuerySchema = z.object({
  timezone: z
    .string()
    .default("UTC")
    .refine((value) => SUPPORTED_TIME_ZONES.has(value), {
      message: 'Unknown time zone. Use an IANA name such as "Europe/Berlin"',
    }),
});

export type HistoryQuery = z.infer<typeof historyQuerySchema>;
export type StatsQuery = z.infer<typeof statsQuerySchema>;
