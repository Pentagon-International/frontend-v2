import { Box, Button, Card, Grid, Group, Title } from "@mantine/core";
import { useForm } from "@mantine/form";
import dayjs from "dayjs";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import SingleDateInput from "../../../components/SingleDateInput";
import Dropdown from "../../../components/Dropdown";
import SearchableSelect from "../../../components/SearchableSelect";
import ToastNotification from "../../../components/ToastNotification";
import { URL } from "../../../api/serverUrls";
import { apiCallProtected } from "../../../api/axios";
import { getAPICall } from "../../../service/getApiCall";
import { postAPICall } from "../../../service/postApiCall";
import { API_HEADER } from "../../../store/storeKeys";

type KbReportFormValues = {
  date_from: Date | null;
  date_to: Date | null;
  service_id: string | null;
  salesperson: string | null;
  party_code: string | null;
};

type ServiceMasterItem = {
  id?: number;
  service_code?: string;
  service_name?: string;
};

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
      service_id: null,
      salesperson: null,
      party_code: null,
    },
  });
  const [partyDisplayName, setPartyDisplayName] = useState<string | null>(
    null,
  );

  const { data: servicesData = [], isLoading: servicesLoading } = useQuery({
    queryKey: ["kb-report-services"],
    queryFn: async () => {
      const response = await getAPICall(URL.serviceMaster, API_HEADER);
      return Array.isArray(response) ? (response as ServiceMasterItem[]) : [];
    },
    staleTime: 5 * 60 * 1000,
  });

  const serviceOptions = useMemo(
    () =>
      servicesData
        .filter((item) => item?.id != null)
        .map((item) => ({
          value: String(item.id),
          label: [item.service_code, item.service_name]
            .filter(Boolean)
            .join(" - "),
        })),
    [servicesData],
  );

  const { data: salespersonsData = [], isLoading: salespersonsLoading } =
    useQuery({
      queryKey: ["kb-report-salespersons"],
      queryFn: async () => {
        const response = await apiCallProtected.post(URL.salespersons, {});
        const data = response as { data?: { sales_person?: string }[] };
        return Array.isArray(data?.data) ? data.data : [];
      },
      staleTime: 5 * 60 * 1000,
    });

  const salespersonOptions = useMemo(() => {
    const names = salespersonsData
      .map((item) => (item?.sales_person || "").trim())
      .filter(Boolean);
    return Array.from(new Set(names)).map((name) => ({
      value: name,
      label: name,
    }));
  }, [salespersonsData]);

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

    if (form.values.service_id) filters.service_id = form.values.service_id;
    if (form.values.salesperson?.trim()) {
      filters.salesperson = form.values.salesperson.trim();
    }
    if (form.values.party_code?.trim()) {
      filters.party_code = form.values.party_code.trim();
    }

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
            <Dropdown
              label="Service"
              placeholder={servicesLoading ? "Loading..." : "Select service"}
              data={serviceOptions}
              value={form.values.service_id}
              onChange={(v) => form.setFieldValue("service_id", v)}
              clearable
              searchable
              disabled={servicesLoading}
              dropdownZIndex={10}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <Dropdown
              label="Salesperson"
              placeholder={
                salespersonsLoading ? "Loading..." : "Select salesperson"
              }
              data={salespersonOptions}
              value={form.values.salesperson}
              onChange={(v) => form.setFieldValue("salesperson", v)}
              clearable
              searchable
              disabled={salespersonsLoading}
              dropdownZIndex={10}
            />
          </Grid.Col>
          <Grid.Col span={{ base: 12, md: 3 }}>
            <SearchableSelect
              size="sm"
              label="Party Name"
              dropdownZIndex={10}
              apiEndpoint={URL.customer}
              placeholder="Type customer name"
              searchFields={["customer_code", "customer_name"]}
              displayFormat={(item: Record<string, unknown>) => ({
                value: String(item.customer_code ?? ""),
                label: String(item.customer_name ?? item.customer_code ?? ""),
              })}
              value={form.values.party_code}
              displayValue={partyDisplayName}
              onChange={(value, selectedData) => {
                form.setFieldValue("party_code", value || null);
                setPartyDisplayName(value ? selectedData?.label ?? null : null);
              }}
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
