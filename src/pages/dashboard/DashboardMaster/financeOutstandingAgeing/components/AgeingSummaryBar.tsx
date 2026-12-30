import { Box, Text } from "@mantine/core";
import type { AgeingBucket } from "../financeOutstandingAgeingTypes";
import { formatOutstandingDays } from "../../outstandingDashboardDisplay";
import { enquiryConversionColors } from "../../EnquiryConversion/enquiryConversionTokens";

type AgeingSummaryBarProps = {
  buckets: AgeingBucket[];
};

/** Top accent per aging bucket — matches Sales outstanding cards. */
const CARD_TOP_COLORS = [
  "#153F72",
  "#22C55E",
  "#64748B",
  "#F59E0B",
  "#FB923C",
  "#EA580C",
  "#DC2626",
  "#991B1B",
] as const;

export function AgeingSummaryBar({ buckets }: AgeingSummaryBarProps) {
  return (
    <Box className="outstanding-kpi-container">
    <Box className="outstanding-kpi-list">
      {buckets.map((bucket, index) => {
        const isDso = bucket.id === "dso_days";
        const is180Plus = /180\+/.test(bucket.label);
        const featured = bucket.id === "net_outstanding" || is180Plus;
        return (
          <Box
            key={`${bucket.id}-${bucket.label}-${index}`}
            className={`outstanding-kpi-card${featured ? " outstanding-kpi-featured" : ""}`}
            style={{
              borderRadius: 8,
              border: "1px solid #E9ECEF",
              background: "#FFFFFF",
              padding: "7px 9px",
              boxShadow: "0 1px 2px rgba(16, 24, 40, 0.04)",
              borderTop: `2px solid ${CARD_TOP_COLORS[index] ?? "#94A3B8"}`,
            }}
          >
            <Text
              size="10px"
              fw={600}
              c={enquiryConversionColors.subHeading}
              tt="uppercase"
              lts={0.6}
              component="div"
            >
              {bucket.label}
            </Text>
            <Text
              mt={6}
              fw={700}
              fz={{ base: 16, sm: 18 }}
              c={enquiryConversionColors.heading}
              lh={1.1}
              style={{ fontVariantNumeric: "tabular-nums" }}
            >
              {isDso
                ? formatOutstandingDays(bucket.raw)
                : bucket.amountDisplay ?? "—"}
            </Text>
            {!isDso ? (
              <Text fz={11} fw={500} c={enquiryConversionColors.subHeading} mt={2} lh={1.3}>
                {bucket.pct.toFixed(1)}%
              </Text>
            ) : null}
            {is180Plus && bucket.pct > 0 ? (
              <Text size="10px" fw={600} c="#EF4444" mt={2}>
                High risk
              </Text>
            ) : null}
          </Box>
        );
      })}
    </Box>
    </Box>
  );
}
