import { Box, Grid, Text } from "@mantine/core";
import type { ChargeTaxTotalsBox } from "../utils/chargeTaxTotals";
import { formatMoneyAmountForUi } from "../utils/nonDecimalMoneyAmount";

/** Totals strip columns; render inside a Mantine Grid. */
export function ChargeTaxTotalsStrip({
  boxes,
}: {
  boxes: ChargeTaxTotalsBox[];
}) {
  const span = Math.max(2, 12 / Math.max(boxes.length, 1));
  return (
    <>
      {boxes.map((box) => (
        <Grid.Col key={box.key} span={span}>
          <Box>
            <Text size="sm" fw={500} c="dimmed" mb={4}>
              {box.label}
            </Text>
            <Text size="lg" fw={600} c="#105476">
              {formatMoneyAmountForUi(box.value)}
            </Text>
          </Box>
        </Grid.Col>
      ))}
    </>
  );
}
