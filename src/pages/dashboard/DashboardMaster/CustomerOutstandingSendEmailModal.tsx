import { useEffect, useState } from "react";
import { Button, Group, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { IconPaperclip, IconSend } from "@tabler/icons-react";
import toast from "react-hot-toast";
import { apiCallProtected } from "../../../api/axios";
import { URL } from "../../../api/serverUrls";
import type { CustomerOutstandingVsOverdueItem } from "../../../service/dashboard.service";
import { getDashboardDisplayCurrencyFields } from "../../../utils/dashboardDisplayCurrency";
import useAuthStore from "../../../store/authStore";
import { formatUserInteger } from "../../../utils/userNumberFormat";
import { formatOutstandingDays, getDashboardCurrencySymbol } from "./outstandingDashboardDisplay";

function parseEmails(emailString: string): string[] {
  if (!emailString?.trim()) return [];
  const cleaned = emailString
    .replace(/[\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned
    .split(/[,;]+/)
    .map((e) => e.trim())
    .filter(Boolean);
}

function isValidEmail(email: string): boolean {
  if (!email?.trim()) return false;
  const trimmed = email.trim();
  const emailRegex =
    /^[a-zA-Z0-9][a-zA-Z0-9._+-]*@[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z]{2,}$/;
  if (trimmed.includes("..")) return false;
  if (trimmed.startsWith(".") || trimmed.endsWith(".")) return false;
  if (trimmed.includes("@.") || trimmed.includes(".@")) return false;
  return emailRegex.test(trimmed);
}

function cleanEmailString(emailStr: string | null | undefined): string {
  if (!emailStr) return "";
  return String(emailStr)
    .replace(/[\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();
}

function normalizeCcField(cc: string | string[] | null | undefined): string {
  if (!cc) return "";
  if (Array.isArray(cc)) {
    return cleanEmailString(cc.filter(Boolean).join(", "));
  }
  return cleanEmailString(cc);
}

function defaultOutstandingMessageParts(
  row: CustomerOutstandingVsOverdueItem,
  asOf: string | null | undefined,
  isSalesperson: boolean,
  currency?: string,
  countryCode?: string | null,
): { intro: string; details: string } {
  const customer = row.customer_name?.trim() || row.customer_code || "the customer";
  const customerLabel =
    row.customer_code && row.customer_name?.trim()
      ? `${customer} (${row.customer_code})`
      : customer;
  const dateText = asOf?.trim() ? ` as of ${asOf.trim()}` : "";
  const symbol = getDashboardCurrencySymbol(currency, countryCode);
  const money = (value: string | number | undefined | null) =>
    `${symbol}${formatUserInteger(value, countryCode, currency)}`;

  const intro = isSalesperson
    ? `Please find below the summary of outstanding and overdue amounts for the customers assigned to you${dateText}. The attached CSV file provides a customer-wise breakdown for your review.\n\nWe kindly request that you review these balances and follow up with the respective customers regarding pending payments. Should you require any further information, please do not hesitate to contact us.`
    : `Please find below the statement of your outstanding and overdue amounts${dateText}. The attached CSV file provides a document-wise breakdown for your review.\n\nWe kindly request that you review the statement and arrange payment of any overdue amounts. If you have already made the payment or notice any discrepancy, please contact us with the relevant details.`;

  const identity: string[] = [];
  if (isSalesperson) {
    identity.push(`Salesperson: ${row.salesperson?.trim() || "—"}`);
    if (row.location?.trim()) identity.push(`Location: ${row.location.trim()}`);
    if (row.customer_count != null && row.customer_count !== "") {
      identity.push(`Customers: ${formatUserInteger(row.customer_count, countryCode)}`);
    }
  } else {
    identity.push(`Customer: ${customerLabel}`);
    if (row.location?.trim()) identity.push(`Location: ${row.location.trim()}`);
    if (row.salesperson?.trim()) identity.push(`Salesperson: ${row.salesperson.trim()}`);
  }

  const amounts = [`Outstanding: ${money(row.outstanding)}`];
  if (row.unadjust != null && row.unadjust !== "") {
    amounts.push(`Unadjusted Credit: ${money(row.unadjust)}`);
  }
  if (row.net_outstanding != null && row.net_outstanding !== "") {
    amounts.push(`Net Outstanding: ${money(row.net_outstanding)}`);
  }
  amounts.push(
    `Overdue: ${money(row.overdue)}`,
    `DSO Days: ${formatOutstandingDays(row.dso_days ?? 0)}`,
  );

  const aging = [
    `1-30 Days: ${money(row.days_1_30)}`,
    `31-60 Days: ${money(row.days_31_60)}`,
    `61-90 Days: ${money(row.days_61_90 ?? row.days_61_plus)}`,
    `90-180 Days: ${money(row.days_90_180)}`,
    `180+ Days: ${money(row.days_180_plus)}`,
  ];
  const additional = [
    `Risk: ${row.risk || "LOW"}`,
    `Open Line Count: ${formatUserInteger(row.open_line_count ?? 0, countryCode)}`,
  ];
  if (asOf?.trim()) additional.push(`As of: ${asOf.trim()}`);

  return {
    intro,
    details: [identity, amounts, aging, additional].map((lines) => lines.join("\n")).join("\n\n"),
  };
}

function defaultOutstandingMessage(
  row: CustomerOutstandingVsOverdueItem,
  asOf: string | null | undefined,
  isSalesperson: boolean,
  currency?: string,
  countryCode?: string | null,
): string {
  const { intro, details } = defaultOutstandingMessageParts(
    row, asOf, isSalesperson, currency, countryCode,
  );
  return `${intro}\n\n${details}`;
}

export type CustomerOutstandingSendEmailModalProps = {
  opened: boolean;
  onClose: () => void;
  row: CustomerOutstandingVsOverdueItem | null;
  companyName: string;
  asOf?: string | null;
  isSalesperson?: boolean;
  currency?: string;
  filters?: {
    location?: string;
    branch_code?: string;
    trade?: string;
    service?: string;
  };
};

export function CustomerOutstandingSendEmailModal({
  opened,
  onClose,
  row,
  companyName,
  asOf,
  isSalesperson = false,
  currency,
  filters,
}: CustomerOutstandingSendEmailModalProps) {
  const countryCode = useAuthStore((state) => state.user?.country?.country_code);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailForm, setEmailForm] = useState({
    to_email: "",
    cc_email: "",
    subject: "",
    message: "",
  });
  const [emailErrors, setEmailErrors] = useState({
    to_email: "",
    cc_email: "",
  });

  useEffect(() => {
    if (!opened || !row) return;
    const cleanedTo = cleanEmailString(row.salesperson_email ?? "");
    const cleanedCc = normalizeCcField(row.cc_mail);
    const cust = isSalesperson
      ? row.salesperson?.trim() || "Salesperson"
      : row.customer_name?.trim() || row.customer_code || "Customer";
    setEmailForm({
      to_email: cleanedTo,
      cc_email: cleanedCc,
      subject: `Statement of Outstanding - ${cust}${asOf?.trim() ? ` - ${asOf.trim()}` : ""}`,
      message: defaultOutstandingMessage(row, asOf, isSalesperson, currency, countryCode),
    });
    setEmailErrors({ to_email: "", cc_email: "" });
  }, [opened, row, asOf, isSalesperson, currency, countryCode]);

  const handleClose = () => {
    setEmailErrors({ to_email: "", cc_email: "" });
    onClose();
  };

  const handleSendEmail = async () => {
    if (!row) {
      toast.error("No customer row available to send email");
      return;
    }
    if (!emailForm.subject.trim()) {
      toast.error("Please enter an email subject");
      return;
    }

    const toEmailString = emailForm.to_email.trim();
    if (!toEmailString) {
      setEmailErrors((e) => ({
        ...e,
        to_email: "Please enter recipient email address(es)",
      }));
      toast.error("Please enter recipient email address(es)");
      return;
    }

    const toEmailArray = parseEmails(toEmailString);
    if (toEmailArray.length === 0) {
      setEmailErrors((e) => ({
        ...e,
        to_email: "Please enter valid email address(es)",
      }));
      toast.error(
        "Please enter valid email address(es) separated by comma or semicolon"
      );
      return;
    }

    const invalidTo = toEmailArray.filter((em) => !isValidEmail(em));
    if (invalidTo.length > 0) {
      setEmailErrors((e) => ({
        ...e,
        to_email: `Invalid email address(es): ${invalidTo.join(", ")}`,
      }));
      toast.error(`Invalid email address(es): ${invalidTo.join(", ")}`);
      return;
    }

    const ccEmailString = emailForm.cc_email.trim();
    let ccEmailArray: string[] = [];
    if (ccEmailString) {
      ccEmailArray = parseEmails(ccEmailString);
      if (ccEmailArray.length > 0) {
        const invalidCc = ccEmailArray.filter((em) => !isValidEmail(em));
        if (invalidCc.length > 0) {
          setEmailErrors((e) => ({
            ...e,
            cc_email: `Invalid email address(es): ${invalidCc.join(", ")}`,
          }));
          toast.error(`Invalid CC email address(es): ${invalidCc.join(", ")}`);
          return;
        }
      }
    }

    setEmailErrors({ to_email: "", cc_email: "" });

    const parts = defaultOutstandingMessageParts(
      row, asOf, isSalesperson, currency, countryCode,
    );
    const currentMessage = emailForm.message.trim();
    // The backend renders unchanged details as a formatted summary.
    const hasDefaultDetails = currentMessage.includes(parts.details);
    const introMessage = hasDefaultDetails
      ? currentMessage.replace(parts.details, "").trim()
      : currentMessage;
    const includeSummary = !currentMessage || (hasDefaultDetails && !!introMessage);

    const emailPayload = {
      to_email: toEmailArray.join(", "),
      cc_email: ccEmailArray.length > 0 ? ccEmailArray.join(", ") : "",
      subject: emailForm.subject.trim(),
      message: !currentMessage
        ? parts.intro
        : includeSummary
          ? introMessage
          : currentMessage,
      include_summary: includeSummary,
      company: companyName,
      currency,
      ...getDashboardDisplayCurrencyFields(),
      ...(isSalesperson
        ? { report_type: "salesperson", salesman: row.salesperson || "", risk: row.risk || "LOW" }
        : {
            report_type: "customer",
            customer_code: row.customer_code || "",
            ...filters,
          }),
    };

    setSendingEmail(true);
    try {
      const response = await apiCallProtected.post(
        URL.dashboard.customerOutstandingVsOverdueEmail,
        emailPayload,
      );
      const successMessage =
        (response as { data?: { message?: string } })?.data?.message ||
        "Email sent successfully";
      toast.success(successMessage);
      handleClose();
    } catch (err: unknown) {
      const ax = err as {
        response?: { data?: { message?: string } };
        message?: string;
      };
      toast.error(ax?.response?.data?.message || ax?.message || "Failed to send email");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <Modal
      opened={opened && !!row}
      onClose={handleClose}
      title={
        <Text size="lg" fw={600} c="#1E293B">
          Send Email - Outstanding Details
        </Text>
      }
      size="lg"
      centered
      zIndex={500}
      overlayProps={{
        backgroundOpacity: 0.55,
        blur: 3,
      }}
    >
      <Stack gap="md">
        <TextInput
          label="To Email"
          placeholder="name@example.com, name2@example.com or name@example.com; name2@example.com"
          value={emailForm.to_email}
          onChange={(e) => {
            setEmailForm({ ...emailForm, to_email: e.target.value });
            if (emailErrors.to_email) {
              setEmailErrors({ ...emailErrors, to_email: "" });
            }
          }}
          error={emailErrors.to_email}
          required
        />

        <TextInput
          label="CC Email"
          placeholder="cc@example.com, cc2@example.com"
          value={emailForm.cc_email}
          onChange={(e) => {
            setEmailForm({ ...emailForm, cc_email: e.target.value });
            if (emailErrors.cc_email) {
              setEmailErrors({ ...emailErrors, cc_email: "" });
            }
          }}
          error={emailErrors.cc_email}
        />

        <TextInput
          label="Subject"
          placeholder="Enter email subject"
          value={emailForm.subject}
          onChange={(e) => setEmailForm({ ...emailForm, subject: e.target.value })}
        />

        <Textarea
          label="Message"
          placeholder="Enter email message"
          value={emailForm.message}
          onChange={(e) => setEmailForm({ ...emailForm, message: e.target.value })}
          minRows={6}
          autosize
          maxRows={16}
        />

        <Group
          gap={8}
          wrap="nowrap"
          p={12}
          style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 6 }}
        >
          <IconPaperclip size={16} color="#153F72" />
          <Text size="sm" c="#334155">
            {isSalesperson
              ? "A CSV file with the outstanding summary for each customer will be attached."
              : "A CSV file with the customer's document-wise outstanding breakdown will be attached."}
          </Text>
        </Group>

        <Group justify="flex-end" mt="md">
          <Button variant="outline" onClick={handleClose} disabled={sendingEmail}>
            Cancel
          </Button>
          <Button
            onClick={() => void handleSendEmail()}
            loading={sendingEmail}
            leftSection={<IconSend size={16} />}
            color="blue"
          >
            Send
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
