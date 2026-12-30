import { SegmentedControl } from "@mantine/core";

export function ViewToggle({
  value,
  onChange,
  partyLabel,
}: {
  value: "branch" | "party";
  onChange: (value: "branch" | "party") => void;
  partyLabel: string;
}) {
  return (
    <SegmentedControl
      size="xs"
      radius="md"
      data={[
        { label: "By Branch", value: "branch" },
        { label: `By ${partyLabel}`, value: "party" },
      ]}
      value={value}
      onChange={(next) => onChange(next === "party" ? "party" : "branch")}
      styles={{
        root: { maxWidth: 280 },
        label: { fontWeight: 700, fontSize: 11 },
      }}
    />
  );
}
