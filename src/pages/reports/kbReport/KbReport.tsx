import { Box, Button, Card, Grid, Group, Select, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import dayjs from "dayjs";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import SingleDateInput from "../../../components/SingleDateInput";
import ToastNotification from "../../../components/ToastNotification";
import { URL } from "../../../api/serverUrls";
import { postAPICall } from "../../../service/postApiCall";

type KbReportFormValues = {
  date_from: Date | null;
  date_to: Date | null;
  service: string | null;
};

const SERVICE_OPTIONS = [
  { value: "AIR", label: "AIR" },
  { value: "FCL", label: "FCL" },
  { value: "LCL", label: "LCL" },
];

function toApiService(service: string | null): string {
  if (!service) return "";
  const map: Record<string, string> = {
    AIR: "Air",
    FCL: "FCL",
    LCL: "LCL",
  };
  return map[service] || service;
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export default function KbReport() {
  const navigate = useNavigate();
  const [printing, setPrinting] = useState(false);

  const form = useForm<KbReportFormValues>({
    initialValues: {
      date_from: dayjs().startOf("month").toDate(),
      date_to: dayjs().endOf("month").toDate(),
      service: null,
    },
  });

  const handleDownload = async () => {
    const filters: Record<string, string> = {};

    if (form.values.date_from) {
      filters.date_from = dayjs(form.values.date_from).format("YYYY-MM-DD");
    }
    if (form.values.date_to) {
      filters.date_to = dayjs(form.values.date_to).format("YYYY-MM-DD");
    }
    if (
      form.values.date_from &&
      form.values.date_to &&
      dayjs(form.values.date_from).isAfter(dayjs(form.values.date_to), "day")
    ) {
      ToastNotification({
        type: "error",
        message: "Date From cannot be after Date To",
      });
      return;
    }

    const service = toApiService(form.values.service);
    if (service) filters.service = service;

    const body = {
      report_type: "kb_report",
      format: "csv",
      filters,
    };

    setPrinting(true);
    try {
      const response = (await postAPICall(URL.reportsGenerate, body, {
        responseType: "blob",
      })) as { data?: Blob; headers?: { "content-type"?: string } };

      const blob =
        response?.data instanceof Blob
          ? response.data
          : (response as unknown as Blob);
      if (!(blob instanceof Blob) || blob.size === 0) {
        throw new Error("Empty response from server");
      }

      const head = await blob.slice(0, 256).text();
      const headTrim = head.trimStart();
      if (headTrim.startsWith("{") || headTrim.startsWith("[")) {
        const fullText = await blob.text();
        let parsed: { detail?: unknown; message?: unknown; error?: unknown };
        try {
          parsed = JSON.parse(fullText) as typeof parsed;
        } catch {
          throw new Error(
            fullText.slice(0, 500) || "Invalid response from server",
          );
        }
        const raw = parsed.detail ?? parsed.message ?? parsed.error ?? fullText;
        const msg = Array.isArray(raw)
          ? raw.map(String).join(", ")
          : typeof raw === "string"
            ? raw
            : JSON.stringify(raw);
        throw new Error(msg || "Report generation failed");
      }

      const stamp = dayjs().format("YYYYMMDD-HHmmss");
      downloadBlob(blob, `kb-report-${stamp}.csv`);
      ToastNotification({ type: "success", message: "Report downloaded" });
    } catch (e: unknown) {
      const err = e as {
        response?: { data?: Blob; status?: number };
        message?: string;
      };
      let message = err?.message || "Failed to generate report";
      const data = err?.response?.data;
      if (data instanceof Blob) {
        try {
          const text = await data.text();
          const parsed = JSON.parse(text) as {
            detail?: string;
            message?: string;
          };
          message = parsed.detail || parsed.message || text || message;
        } catch {
          /* keep default message */
        }
      }
      ToastNotification({ type: "error", message });
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Box>
      <Group justify="space-between" mb="md">
        <Title order={4} style={{ color: "#105476" }}>
          KB Report
        </Title>
      </Group>

      <Card withBorder radius="md" padding="lg">
        <Grid gutter="sm">
          <Grid.Col span={{ base: 12, md: 3 }}>
            <SingleDateInput
              label="Date From"
              value={form.values.date_from}
              onChange={(d) => form.setFieldValue("date_from", d)}
              allowDeselection
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <SingleDateInput
              label="Date To"
              value={form.values.date_to}
              onChange={(d) => form.setFieldValue("date_to", d)}
              allowDeselection
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <Select
              label="Service"
              placeholder="Select service"
              data={SERVICE_OPTIONS}
              value={form.values.service}
              onChange={(v) => form.setFieldValue("service", v)}
              clearable
              searchable
            />
          </Grid.Col>
        </Grid>

        <Group justify="flex-end" mt="lg">
          <Button variant="default" onClick={() => navigate("/reports")}>
            Back
          </Button>
          <Button
            color="#105476"
            loading={printing}
            onClick={() => void handleDownload()}
          >
            Download CSV
          </Button>
        </Group>
      </Card>
    </Box>
  );
}
