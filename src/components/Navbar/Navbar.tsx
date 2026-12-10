import {
  Box,
  Center,
  Divider,
  Flex,
  Image,
  ScrollArea,
  Stack,
} from "@mantine/core";
import {
  IconFileSettings,
  IconHelpCircle,
  IconKeyboard,
  IconMessageQuestion,
  IconPlaneInflight,
  IconRosetteDiscount,
  IconSettingsSpark,
  IconShip,
  IconChevronsLeft,
  IconChevronsRight,
  IconFileAnalytics,
  IconUserPlus,
  IconUsers,
  IconPackage,
  IconMapPin,
  IconMapPinFilled,
  IconChartPie2,
  IconLayoutDashboard,
  IconChartLine,
  IconPlane,
  IconPlaneDeparture,
  IconPlaneArrival,
  IconFerry,
  IconFerryFilled,
  IconFileDescription,
  IconCircleCheck,
  IconGitBranch,
  IconReceiptTax,
  IconSearch,
  IconReceipt2,
  IconReceipt,
  IconReceiptOff,
  IconReceiptFilled,
  IconWorld,
  IconCash,
  IconWorldDollar,
  IconReportMoney,
  IconCashOff,
  IconChecklist,
  IconBriefcase,
  IconFileInvoiceFilled,
  IconFileInvoice,
  IconBook2,
  IconBookOff,
  IconList,
  IconLink,
  IconFileUpload,
  IconFiles,
  IconRobot,
  IconAutomation,
  IconTruck,
  IconLockOpen,
  IconCloudComputing,
  IconUserCheck,
  IconBuildingBank,
} from "@tabler/icons-react";
import {
  CHATBOT_PATH,
  IMPORT_JOB_PATH,
  ODEX_JOBS_PATH,
  VENDOR_INVOICE_PATH,
} from "../../pages/Workflow/jobcreation/workflowUrls";
import {
  CHA_AIR_EXPORT_CONFIG,
  CHA_AIR_IMPORT_CONFIG,
  CHA_OCEAN_EXPORT_CONFIG,
  CHA_OCEAN_IMPORT_CONFIG,
} from "../../pages/Transportation/chaJob/chaJobConfig";
import PentLogoFull from "../../assets/images/pentagon-prime.svg";
import PentLogo from "../../assets/images/logo.svg";
import { SimpleNavLink } from "./SimpleNavLink";
import { CollapsibleNav } from "./CollapsibleNav";
import { SubNavLink } from "./SubNavLink";
import { NestedSubNavLink } from "./NestedSubNavLink";
import { SectionTitle } from "./SectionTitle";
import { useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import useAuthStore from "../../store/authStore";
import { useCanAccessAccountsSubNav } from "../../hooks/useCanAccessAccountsSubNav";
import { canAccessReports } from "../../pages/masters/customer-relationship-mapping/customerRelationshipMappingAccess";
import { useCanAccessCheckerPage } from "../../hooks/useCanPostDocuments";

const Navbar = ({
  opened,
  toggle,
}: {
  opened: boolean;
  toggle: () => void;
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const isManagerOrAdmin = Boolean(user?.is_manager || user?.is_staff);
  const hasQuotationApprovalPermission = Boolean(
    user?.screen_permissions?.quotation_approval,
  );
  const showQuotationApproval =
    isManagerOrAdmin && hasQuotationApprovalPermission;
  const showJobProfitApproval =
    Boolean(user?.is_staff) ||
    Boolean(user?.screen_permissions?.job_profit_approval);
  const showFinanceDashboard =
    Boolean(user?.is_staff) ||
    Boolean(user?.screen_permissions?.finance_dashboard);
  const showCheckerPage = useCanAccessCheckerPage();
  const showCreditLimitOverrideApproval =
    Boolean(user?.is_staff) ||
    Boolean(user?.screen_permissions?.credit_override_approval);
  const showPaymentApprovalList = Boolean(
    user?.screen_permissions?.payment_approval_screen,
  );
  const showSalaryJournalVoucherUpload = Boolean(
    user?.screen_permissions?.salary_journal_voucher_upload,
  );
  const showAccountsSubNav = useCanAccessAccountsSubNav();
  const showReports = canAccessReports(user);
  const [isSalesOpen, setIsSalesOpen] = useState(false);
  const [isTariffOpen, setIsTariffOpen] = useState(false);
  const [, setIsCustomerServiceOpen] = useState(false);
  const [isSeaExportOpen, setIsSeaExportOpen] = useState(false);
  const [isAirOpen, setIsAirOpen] = useState(false);
  const [isInlandOpen, setIsInlandOpen] = useState(false);
  const [isChaOpen, setIsChaOpen] = useState(false);
  const [isAccountsOpen, setIsAccountsOpen] = useState(false);
  const [isDashboardOpen, setIsDashboardOpen] = useState(false);
  const [isFinanceDashboardOpen, setIsFinanceDashboardOpen] = useState(false);
  const [isAutomationOpen, setIsAutomationOpen] = useState(false);

  // Keep Accounts expanded when on receipt, payment, overseas-receipt or supplier-invoice routes
  useEffect(() => {
    if (
      location.pathname.startsWith("/automation/") ||
      location.pathname.startsWith("/workflow/hbl-document-manager") ||
      location.pathname.startsWith("/workflow/invoice-manager")
    ) {
      setIsAutomationOpen(true);
    }
    if (
      location.pathname.startsWith("/receipt") ||
      location.pathname.startsWith("/payment") ||
      location.pathname.startsWith("/payment-request-approval") ||
      location.pathname.startsWith("/payment-request-override-approval") ||
      location.pathname.startsWith("/supplier-invoice") ||
      location.pathname.startsWith("/supplier-invoice-rcm") ||
      location.pathname.startsWith("/overseas-receipt") ||
      location.pathname.startsWith("/overseas-payment") ||
      location.pathname.startsWith("/journal-voucher") ||
      location.pathname.startsWith("/journal-voucher-reversal") ||
      location.pathname.startsWith("/subledger-enquiry") ||
      location.pathname.startsWith("/cheque-clearance") ||
      location.pathname.startsWith("/document-allocation") ||
      location.pathname.startsWith("/debit-credit-note-trade") ||
      location.pathname.startsWith("/debit-credit-note-non-trade") ||
      location.pathname.startsWith("/job-closure") ||
      location.pathname.startsWith("/job-reopen") ||
      location.pathname.startsWith("/bank-reconciliation") ||
      location.pathname.startsWith("/checker")
    ) {
      if (showAccountsSubNav) {
        setIsAccountsOpen(true);
      }
    }
    if (!showAccountsSubNav) {
      setIsAccountsOpen(false);
    }
    if (
      location.pathname.startsWith("/job-profit-verification") ||
      location.pathname.startsWith("/pipeline") ||
      location.pathname.startsWith("/lead") ||
      location.pathname.startsWith("/quotation") ||
      location.pathname.startsWith("/potential-customers") ||
      location.pathname.startsWith("/call-entry")
    ) {
      setIsSalesOpen(true);
    }
    if (location.pathname.startsWith("/finance-dashboard")) {
      setIsFinanceDashboardOpen(true);
    }
    if (location.pathname.startsWith("/cha/")) {
      setIsChaOpen(true);
    }
  }, [location.pathname, showAccountsSubNav]);

  const handleLogoClick = () => {
    // Navigate to dashboard with reset flag if not already at base level
    if (location.pathname === "/") {
      // Already on dashboard - navigate with reset flag to reset drill levels
      navigate("/", { state: { resetDashboard: true }, replace: true });
    } else {
      // Navigate to dashboard
      navigate("/", { state: { resetDashboard: true } });
    }
  };
  return (
    <Box style={{ height: "100%", display: "flex", flexDirection: "column" }}>
      <>
        {/* Logo and Title */}
        <Box
          px="sm"
          pt={!opened ? 12 : 4}
          pb={!opened ? 12 : 8}
          style={{
            width: "100%",
            display: "flex",
            flexDirection: "column",
            flexShrink: 0,
          }}
        >
          <Center>
            <Flex
              justify="center"
              align="center"
              style={{
                position: "relative",
                backgroundColor: "transparent",
                width: "100%",
                height: "45px",
                cursor: "pointer",
                gap: !opened ? "2px" : "",
              }}
              onClick={handleLogoClick}
            >
              {opened ? (
                <>
                  <Image
                    src={PentLogoFull}
                    alt="Pulse Logo"
                    width="auto"
                    fit="contain"
                    height={45}
                  />

                  <IconChevronsLeft
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle();
                    }}
                    style={{ position: "absolute", right: 0, color: "#5A8AB0" }}
                    size={24}
                  />
                </>
              ) : (
                <>
                  <Image
                    src={PentLogo}
                    alt="Pulse Logo"
                    width="auto"
                    fit="contain"
                    height={28}
                  />

                  <IconChevronsRight
                    onClick={(e) => {
                      e.stopPropagation();
                      toggle();
                    }}
                    style={{ color: "#5A8AB0" }}
                    size={24}
                  />
                </>
              )}
            </Flex>
          </Center>
        </Box>

        {/* Scroll Area */}
        <ScrollArea
          type="never"
          style={{
            flex: 1,
            overflow: "auto",
          }}
        >
          <Flex
            style={{
              justifyContent: "center",
              width: "100%",
              flexDirection: "column",
              alignItems: !opened ? "center" : "",
            }}
          >
            {/* Core Section */}
            <Stack mt={!opened ? 0 : 8} gap={4}>
              {opened ? (
                <SectionTitle title="Core" />
              ) : (
                <Divider mb="xs" color="#1A2D42" size="sm" />
              )}
              <CollapsibleNav
                label="Dashboard"
                openedLocal={isDashboardOpen}
                setOpenedLocal={setIsDashboardOpen}
                icon={IconChartPie2}
              >
                <SubNavLink
                  parent="Dashboard"
                  label="Overview"
                  icon={IconLayoutDashboard}
                  path="/"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsFinanceDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Dashboard"
                  label="Enquiry Conversion"
                  icon={IconChartLine}
                  path="/dashboard/enquiry-conversion"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsFinanceDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Dashboard"
                  label="Call Entry"
                  icon={IconKeyboard}
                  path="/dashboard/call-entry-dashboard"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsFinanceDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Dashboard"
                  label="Outstanding / Overdue"
                  icon={IconChartLine}
                  path="/dashboard/customer-outstanding-vs-overdue"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsFinanceDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Dashboard"
                  label="Budget vs Actual"
                  icon={IconChartLine}
                  path="/dashboard/budget-vs-actual"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsFinanceDashboardOpen,
                  }}
                />
              </CollapsibleNav>
              {showFinanceDashboard && (
              <CollapsibleNav
                label="Finance Dashboard"
                openedLocal={isFinanceDashboardOpen}
                setOpenedLocal={setIsFinanceDashboardOpen}
                icon={IconReportMoney}
              >
                <SubNavLink
                  parent="Finance Dashboard"
                  label="Profitability"
                  icon={IconReportMoney}
                  path="/finance-dashboard/profitability"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Finance Dashboard"
                  label="Collection Target vs Performance"
                  icon={IconCash}
                  path="/finance-dashboard/collection-target-vs-performance"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Finance Dashboard"
                  label="Outstanding & Ageing"
                  icon={IconReceipt2}
                  path="/finance-dashboard/outstanding-ageing"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsDashboardOpen,
                  }}
                />
                <SubNavLink
                  parent="Finance Dashboard"
                  label="Pending Activities"
                  icon={IconChecklist}
                  path="/finance-dashboard/pending-activities"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                    setIsAccountsOpen,
                    setIsDashboardOpen,
                  }}
                />
              </CollapsibleNav>
              )}
              <Box>
                <CollapsibleNav
                  label="Sales"
                  openedLocal={isSalesOpen}
                  setOpenedLocal={setIsSalesOpen}
                  icon={IconRosetteDiscount as any}
                >
                  <SubNavLink
                    parent="Sales"
                    label="Lead"
                    icon={IconUsers}
                    path="/lead"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="Call Entry"
                    icon={IconKeyboard}
                    path="/call-entry"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="Enquiry"
                    icon={IconMessageQuestion}
                    path="/enquiry"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="RFQ"
                    icon={IconMessageQuestion}
                    path="/rfq"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="Quotation"
                    icon={IconFileDescription}
                    path="/quotation"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  {showQuotationApproval && (
                    <SubNavLink
                      parent="Sales"
                      label="Quotation Approval"
                      icon={IconCircleCheck}
                      path="/quotation-approval"
                      collapsibles={{
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                  )}
                  <SubNavLink
                    parent="Sales"
                    label="Potential Customers"
                    icon={IconUserPlus}
                    path="/potential-customers"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="Pipeline"
                    icon={IconGitBranch}
                    path="/pipeline"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Sales"
                    label="Job Profit Verification"
                    icon={IconFileAnalytics}
                    path="/job-profit-verification"
                    collapsibles={{
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsSeaExportOpen,
                      setIsAccountsOpen,
                    }}
                  />
                  {showJobProfitApproval && (
                    <SubNavLink
                      parent="Sales"
                      label="Job Profit Verification Approval"
                      icon={IconCircleCheck}
                      path="/job-profit-verification-approval"
                      collapsibles={{
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                        setIsAccountsOpen,
                      }}
                    />
                  )}

                  {/* Tariff collapsible submenu */}
                  <CollapsibleNav
                    openedLocal={isTariffOpen}
                    setOpenedLocal={setIsTariffOpen}
                    label="Tariff"
                    icon={IconFileSettings as any}
                    parent="Sales"
                  >
                    <NestedSubNavLink
                      parent="Sales"
                      subParent="Tariff"
                      label="Freight"
                      path="/tariff/freight"
                      icon={IconPackage as any}
                      collapsibles={{
                        setIsCustomerServiceOpen,
                        setIsTariffOpen,
                        setIsSalesOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <NestedSubNavLink
                      parent="Sales"
                      subParent="Tariff"
                      label="Contracts"
                      path="/tariff/contracts"
                      icon={IconFileDescription as any}
                      collapsibles={{
                        setIsCustomerServiceOpen,
                        setIsTariffOpen,
                        setIsSalesOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <NestedSubNavLink
                      parent="Sales"
                      subParent="Tariff"
                      label="Origin"
                      path="/tariff/origin"
                      icon={IconMapPin as any}
                      collapsibles={{
                        setIsCustomerServiceOpen,
                        setIsTariffOpen,
                        setIsSalesOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <NestedSubNavLink
                      parent="Sales"
                      subParent="Tariff"
                      label="Destination"
                      path="/tariff/destination"
                      icon={IconMapPinFilled as any}
                      collapsibles={{
                        setIsCustomerServiceOpen,
                        setIsTariffOpen,
                        setIsSalesOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                  </CollapsibleNav>
                </CollapsibleNav>
              </Box>
            </Stack>

            {/* Customer Service Section */}
            {/* <Stack mt={!opened ? 4 : 16} gap={4}>
              {opened ? (
                <SectionTitle title="Customer Service" />
              ) : (
                <Divider my="xs" color="#D5D5D5" size="sm" />
              )}
              <Box>
                <CollapsibleNav
                  label="Customer Service"
                  openedLocal={isCustomerServiceOpen}
                  setOpenedLocal={setIsCustomerServiceOpen}
                  icon={IconHeadphones}
                >
                  <SubNavLink
                    parent="Customer Service"
                    label="Export Booking"
                    icon={IconArrowUpRight}
                    path="/customer-service/export-shipment"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Customer Service"
                    label="Import Booking"
                    icon={IconArrowDownLeft}
                    path="/customer-service/import-shipment"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Customer Service"
                    label="Import to Export Booking"
                    icon={IconArrowsExchange}
                    path="/customer-service/import-to-export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                    }}
                  />
                </CollapsibleNav>
              </Box>
            </Stack> */}

            {/* Transportation Section */}
            <Stack mt={!opened ? 4 : 16} gap={4}>
              {opened ? (
                <SectionTitle title="Transportation" />
              ) : (
                <Divider my="xs" color="#D5D5D5" size="sm" />
              )}
              {/* <SimpleNavLink
                label="Road"
                icon={IconTruck}
                path="/road"
                collapsibles={{
                  setIsSalesOpen,
                  setIsTariffOpen,
                  setIsCustomerServiceOpen,
                }}
              /> */}
              <Box>
                <CollapsibleNav
                  label="Air"
                  openedLocal={isAirOpen}
                  setOpenedLocal={setIsAirOpen}
                  icon={IconPlane as any}
                >
                  <SubNavLink
                    parent="Transportation"
                    label="Air Export Booking"
                    icon={IconPlaneDeparture}
                    path="/air/export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air Import Booking"
                    icon={IconPlaneArrival}
                    path="/air/import-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air Export Job Generation"
                    icon={IconPlaneDeparture}
                    path="/air/job-generation"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air Export Job"
                    icon={IconPlaneDeparture}
                    path="/air/export-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air Import Job"
                    icon={IconPlaneArrival}
                    path="/air/import-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air import DSR"
                    icon={IconList}
                    path="/air/import-dsr"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air export DSR"
                    icon={IconList}
                    path="/air/export-dsr"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Air Import to Export Booking"
                    icon={IconPlaneInflight}
                    path="/air/import-to-export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Service Jobs"
                    icon={IconBriefcase}
                    path="/service-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                </CollapsibleNav>
              </Box>
              <Box>
                <CollapsibleNav
                  label="Inland"
                  openedLocal={isInlandOpen}
                  setOpenedLocal={setIsInlandOpen}
                  icon={IconTruck as any}
                >
                  <SubNavLink
                    parent="Transportation"
                    label="Inland Import Booking"
                    icon={IconTruck}
                    path="/inland/import-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Inland Import Job"
                    icon={IconTruck}
                    path="/inland/import-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Inland Export Booking"
                    icon={IconTruck}
                    path="/inland/export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Inland Export Job Generation"
                    icon={IconTruck}
                    path="/inland/export-job-generation"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Inland Export Job"
                    icon={IconTruck}
                    path="/inland/export-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                </CollapsibleNav>
              </Box>
              <Box>
                <CollapsibleNav
                  label="Ocean"
                  openedLocal={isSeaExportOpen}
                  setOpenedLocal={setIsSeaExportOpen}
                  icon={IconShip as any}
                >
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Export Booking"
                    icon={IconFerry}
                    path="/SeaExport/export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Import Booking"
                    icon={IconFerryFilled}
                    path="/SeaExport/import-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="FCL Job Generation"
                    icon={IconFerry}
                    path="/SeaExport/fcl-job-generation"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="LCL Job Generation"
                    icon={IconFerry}
                    path="/SeaExport/lcl-job-generation"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Export Job"
                    icon={IconFerry}
                    path="/SeaExport/export-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Import Job"
                    icon={IconFerryFilled}
                    path="/SeaExport/import-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Import DSR"
                    icon={IconFileAnalytics}
                    path="/SeaExport/import-dsr"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Export DSR"
                    icon={IconFileDescription}
                    path="/SeaExport/export-dsr"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Ocean Import to Export Booking"
                    icon={IconShip}
                    path="/SeaExport/import-to-export-booking"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label="Service Jobs"
                    icon={IconBriefcase}
                    path="/service-job"
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                      setIsChaOpen,
                    }}
                  />
                </CollapsibleNav>
              </Box>
              <Box>
                <CollapsibleNav
                  label="CHA"
                  openedLocal={isChaOpen}
                  setOpenedLocal={setIsChaOpen}
                  icon={IconBriefcase as any}
                >
                  <SubNavLink
                    parent="Transportation"
                    label={CHA_AIR_IMPORT_CONFIG.navLabel}
                    subNavKey={CHA_AIR_IMPORT_CONFIG.activeSubNavKey}
                    icon={IconPlaneArrival}
                    path={CHA_AIR_IMPORT_CONFIG.basePath}
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsChaOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label={CHA_AIR_EXPORT_CONFIG.navLabel}
                    subNavKey={CHA_AIR_EXPORT_CONFIG.activeSubNavKey}
                    icon={IconPlaneDeparture}
                    path={CHA_AIR_EXPORT_CONFIG.basePath}
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsChaOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label={CHA_OCEAN_IMPORT_CONFIG.navLabel}
                    subNavKey={CHA_OCEAN_IMPORT_CONFIG.activeSubNavKey}
                    icon={IconFerryFilled}
                    path={CHA_OCEAN_IMPORT_CONFIG.basePath}
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsChaOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                    }}
                  />
                  <SubNavLink
                    parent="Transportation"
                    label={CHA_OCEAN_EXPORT_CONFIG.navLabel}
                    subNavKey={CHA_OCEAN_EXPORT_CONFIG.activeSubNavKey}
                    icon={IconFerry}
                    path={CHA_OCEAN_EXPORT_CONFIG.basePath}
                    collapsibles={{
                      setIsSalesOpen,
                      setIsTariffOpen,
                      setIsCustomerServiceOpen,
                      setIsChaOpen,
                      setIsAirOpen,
                      setIsInlandOpen,
                      setIsSeaExportOpen,
                    }}
                  />
                </CollapsibleNav>
              </Box>
            </Stack>

            {/* Desk Section */}
            <Stack mt={!opened ? 4 : 16} gap={4}>
              {opened ? (
                <SectionTitle title="Desk" />
              ) : (
                <Divider my="xs" color="#D5D5D5" size="sm" />
              )}
              <Box>
                <CollapsibleNav
                  label="Accounts"
                  key="Accounts"
                  openedLocal={isAccountsOpen}
                  setOpenedLocal={setIsAccountsOpen}
                  icon={IconReceipt2}
                  expandable={showAccountsSubNav}
                >
                    {showAccountsSubNav && showCheckerPage && (
                      <SubNavLink
                        parent="Accounts"
                        label="Checker"
                        icon={IconUserCheck}
                        path="/checker"
                        collapsibles={{
                          setIsSalesOpen,
                          setIsTariffOpen,
                          setIsCustomerServiceOpen,
                          setIsAirOpen,
                          setIsSeaExportOpen,
                        }}
                      />
                    )}
                    {showAccountsSubNav && (
                    <>
                    <SubNavLink
                      parent="Accounts"
                      label="Receipt"
                      icon={IconReceiptFilled}
                      path="/receipt"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Receipt Reversal"
                      icon={IconReceiptOff}
                      path="/receipt/reversal"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Overseas Receipt"
                      icon={IconWorld}
                      path="/overseas-receipt"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Payment"
                      icon={IconCash}
                      path="/payment"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    {showPaymentApprovalList && (
                      <SubNavLink
                        parent="Accounts"
                        label="Payment Approval List"
                        icon={IconCircleCheck}
                        path="/payment-approval"
                        collapsibles={{
                          setIsSalesOpen,
                          setIsTariffOpen,
                          setIsCustomerServiceOpen,
                          setIsAirOpen,
                          setIsSeaExportOpen,
                        }}
                      />
                    )}
                    <SubNavLink
                      parent="Accounts"
                      label="Overseas Payment"
                      icon={IconWorldDollar}
                      path="/overseas-payment"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Payment Reversal"
                      icon={IconCashOff}
                      path="/payment/reversal"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Payment Request Approval"
                      icon={IconChecklist}
                      path="/payment-request-approval"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    {showCreditLimitOverrideApproval && (
                      <SubNavLink
                        parent="Accounts"
                        label="Credit Limit Override Approval"
                        icon={IconChecklist}
                        path="/payment-request-override-approval"
                        collapsibles={{
                          setIsSalesOpen,
                          setIsTariffOpen,
                          setIsCustomerServiceOpen,
                          setIsAirOpen,
                          setIsSeaExportOpen,
                        }}
                      />
                    )}
                    <SubNavLink
                      parent="Accounts"
                      label="Supplier Invoice"
                      icon={IconFileInvoiceFilled}
                      path="/supplier-invoice"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Unposted Documents"
                      icon={IconFiles}
                      path="/unposted-documents"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Supplier Invoice Reversal"
                      icon={IconFileInvoice}
                      path="/supplier-invoice/reversal"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Journal Voucher"
                      icon={IconBook2}
                      path="/journal-voucher"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    {showSalaryJournalVoucherUpload && (
                      <SubNavLink
                        parent="Accounts"
                        label="Salary JV Upload"
                        icon={IconBook2}
                        path="/journal-voucher/salary-upload"
                        collapsibles={{
                          setIsSalesOpen,
                          setIsTariffOpen,
                          setIsCustomerServiceOpen,
                          setIsAirOpen,
                          setIsSeaExportOpen,
                        }}
                      />
                    )}
                    <SubNavLink
                      parent="Accounts"
                      label="JournalVoucherReversal"
                      icon={IconBookOff}
                      path="/journal-voucher-reversal"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Subledger Enquiry"
                      icon={IconSearch}
                      path="/subledger-enquiry"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Cheque Clearance"
                      icon={IconBuildingBank}
                      path="/cheque-clearance"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Document Allocation"
                      icon={IconLink}
                      path="/document-allocation"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Supplier Invoice RCM"
                      icon={IconFileAnalytics}
                      path="/supplier-invoice-rcm"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Supplier Invoice RCM Reversal"
                      icon={IconFileInvoice}
                      path="/supplier-invoice-rcm/reversal"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Debit/Credit Note Trade"
                      icon={IconReceiptTax}
                      path="/debit-credit-note-trade"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Debit/Credit Note Non Trade"
                      icon={IconReceipt}
                      path="/debit-credit-note-non-trade"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Job Closure"
                      icon={IconCircleCheck}
                      path="/job-closure"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Reopen Job"
                      icon={IconLockOpen}
                      path="/job-reopen"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    <SubNavLink
                      parent="Accounts"
                      label="Bank Reconciliation"
                      icon={IconBuildingBank}
                      path="/bank-reconciliation"
                      collapsibles={{
                        setIsSalesOpen,
                        setIsTariffOpen,
                        setIsCustomerServiceOpen,
                        setIsAirOpen,
                        setIsSeaExportOpen,
                      }}
                    />
                    </>
                    )}
                </CollapsibleNav>
              </Box>
              <SimpleNavLink
                label="Masters"
                key={"Masters"}
                icon={IconFileSettings}
                path="/master"
                collapsibles={{
                  setIsSalesOpen,
                  setIsTariffOpen,
                  setIsCustomerServiceOpen,
                  setIsAirOpen,
                  setIsSeaExportOpen,
                }}
              />
              <SimpleNavLink
                label="Settings"
                key={"Settings"}
                icon={IconSettingsSpark}
                path="/settings"
                collapsibles={{
                  setIsSalesOpen,
                  setIsTariffOpen,
                  setIsCustomerServiceOpen,
                  setIsAirOpen,
                  setIsSeaExportOpen,
                }}
              />
            </Stack>
            {/* Workflow */}

            <Stack mt={!opened ? 4 : 16} gap={4}>
              {opened ? (
                <SectionTitle title="Workflow" />
              ) : (
                <Divider my="xs" color="#D5D5D5" size="sm" />
              )}
              <CollapsibleNav
                label="Automation"
                openedLocal={isAutomationOpen}
                setOpenedLocal={setIsAutomationOpen}
                icon={IconAutomation}
              >
                <SubNavLink
                  parent="Automation"
                  label="Import Job"
                  icon={IconFileUpload}
                  path={IMPORT_JOB_PATH}
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                  }}
                />
                <SubNavLink
                  parent="Automation"
                  label="Vendor Invoice"
                  icon={IconFileInvoice}
                  path={VENDOR_INVOICE_PATH}
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                  }}
                />
                <SubNavLink
                  parent="Automation"
                  label="ODEX Jobs"
                  icon={IconCloudComputing}
                  path={ODEX_JOBS_PATH}
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                  }}
                />
              </CollapsibleNav>
              <SimpleNavLink
                label="Chatbot"
                key={"Chatbot"}
                icon={IconRobot}
                path={CHATBOT_PATH}
                collapsibles={{
                  setIsSalesOpen,
                  setIsTariffOpen,
                  setIsCustomerServiceOpen,
                }}
              />
            </Stack>
            {/* System Section */}
            <Stack mt={!opened ? 4 : 16} gap={4}>
              {opened ? (
                <SectionTitle title="System" />
              ) : (
                <Divider my="xs" color="#D5D5D5" size="sm" />
              )}
              {showReports && (
                <SimpleNavLink
                  label="Reports"
                  icon={IconFileAnalytics}
                  path="/reports"
                  collapsibles={{
                    setIsSalesOpen,
                    setIsTariffOpen,
                    setIsCustomerServiceOpen,
                    setIsAirOpen,
                    setIsSeaExportOpen,
                  }}
                />
              )}
              <SimpleNavLink
                label="Help"
                icon={IconHelpCircle}
                path="/help"
                collapsibles={{
                  setIsSalesOpen,
                  setIsTariffOpen,
                  setIsCustomerServiceOpen,
                  setIsAirOpen,
                  setIsSeaExportOpen,
                }}
              />
            </Stack>
          </Flex>

          {/* View Section */}
          {/* {opened ? <SectionTitle title="View" /> : <Space h="sm" />}
          <NavLink
            label="Collapse"
            key={"Collapse"}
            leftSection={<IconLayoutSidebarLeftCollapse size={20} />}
            styles={getLinkStyles(activeNav === "Collapse", "Collapse")}
            onClick={() => handleNavClick("Collapse", "/collapse")}
          /> */}
        </ScrollArea>
      </>
    </Box>
  );
};

export default Navbar;
