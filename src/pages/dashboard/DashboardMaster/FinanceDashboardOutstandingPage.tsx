import { Box } from "@mantine/core";
import { ERP_LIST_GEIST_ROOT_CLASS } from "../../../components/ERPListPage/erpListGeistShell";
import FinanceOutstandingAndAgeingDashboard from "./FinanceOutstandingAndAgeingDashboard";

/** Finance Dashboard route — Outstanding & Ageing. */
export default function FinanceDashboardOutstandingPage() {
  return (
    <Box className={ERP_LIST_GEIST_ROOT_CLASS} style={{ background: "#F9FAFB" }}>
      <FinanceOutstandingAndAgeingDashboard />
    </Box>
  );
}
