import ExcelJS from "exceljs";
import fs from "fs/promises";
import path from "path";
import { AppError } from "./apiResponse.js";
import { getIstCalendarParts } from "./ist.js";
import { getEnv } from "./env.js";
import { EXPORT_DATASETS, MONTH_KEY_RE, resolveExportScope } from "./excel/helpers.js";
import { loadExportData } from "./excel/dataLoader.js";
import {
  buildBuildingElectricitySheet,
  buildSummarySheet,
  buildTenantsSheet,
  buildWhoOwesSheet,
} from "./excel/sheets/coreSheets.js";
import {
  buildAcBillsSheet,
  buildAcPaymentsSheet,
  buildRentCyclesSheet,
  buildRentPaymentsSheet,
} from "./excel/sheets/billingSheets.js";
import {
  buildCheckoutsSheet,
  buildCombinedFlatSheet,
  buildExpensesSalariesSheet,
  buildTicketsOpsSheet,
} from "./excel/sheets/opsSheets.js";

export { EXPORT_DATASETS };

/**
 * Generate a focused, combined multi-sheet Master, or combined single-sheet Excel workbook.
 */
export async function generateExportWorkbookBuffer({
  dataset = "master",
  range = "month",
  billingMonth = null,
  startMonth = null,
  endMonth = null,
  buildingId = null,
} = {}) {
  const safeDataset = EXPORT_DATASETS.includes(dataset) ? dataset : "master";
  const scope = resolveExportScope({ range, billingMonth, startMonth, endMonth, buildingId });
  const data = await loadExportData(scope);

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Warden PG Management System";
  workbook.created = new Date();
  workbook.calcProperties.fullCalcOnLoad = true;

  if (safeDataset === "master") {
    buildSummarySheet(workbook, data, scope);
    buildWhoOwesSheet(workbook, data, scope);
    buildTenantsSheet(workbook, data, scope);
    buildBuildingElectricitySheet(workbook, data, scope);
    buildRentCyclesSheet(workbook, data, scope);
    buildRentPaymentsSheet(workbook, data, scope);
    buildAcBillsSheet(workbook, data, scope);
    buildAcPaymentsSheet(workbook, data, scope);
    buildExpensesSalariesSheet(workbook, data, scope);
    buildCheckoutsSheet(workbook, data, scope);
    buildTicketsOpsSheet(workbook, data, scope);
  } else if (safeDataset === "combined_flat") {
    buildCombinedFlatSheet(workbook, data, scope);
  } else if (safeDataset === "tenants") {
    buildTenantsSheet(workbook, data, scope);
  } else if (safeDataset === "building_electricity") {
    buildBuildingElectricitySheet(workbook, data, scope);
  } else if (safeDataset === "rent") {
    buildWhoOwesSheet(workbook, data, scope);
    buildRentCyclesSheet(workbook, data, scope);
    buildRentPaymentsSheet(workbook, data, scope);
  } else if (safeDataset === "ac_bills") {
    buildAcBillsSheet(workbook, data, scope);
    buildAcPaymentsSheet(workbook, data, scope);
  } else if (safeDataset === "expenses") {
    buildExpensesSalariesSheet(workbook, data, scope);
  } else if (safeDataset === "operations") {
    buildCheckoutsSheet(workbook, data, scope);
    buildTicketsOpsSheet(workbook, data, scope);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return {
    buffer: Buffer.from(buffer),
    fileName: `warden-pg-${safeDataset.replace(/_/g, "-")}-${scope.fileSlug}.xlsx`,
    dataset: safeDataset,
    scopeLabel: scope.scopeLabel,
  };
}

/**
 * Backward-compatible monthly Master Workbook export (used by existing tests & automated backups).
 */
export async function generateMonthlyWorkbookBuffer(billingMonth, buildingId = null) {
  const { buffer } = await generateExportWorkbookBuffer({
    dataset: "master",
    range: "month",
    billingMonth,
    buildingId,
  });
  return buffer;
}

/**
 * Write monthly Master Workbook to a temp path for worker archival upload.
 */
export async function writeMonthlyWorkbookTempFile(billingMonth) {
  const safeMonth = String(billingMonth || "").trim();
  if (!MONTH_KEY_RE.test(safeMonth)) {
    throw new AppError("billingMonth must be in YYYY-MM format.", 400, "INVALID_MONTH");
  }
  const { backupTmpDir } = getEnv();
  const rootResolved = path.resolve(backupTmpDir);
  await fs.mkdir(rootResolved, { recursive: true });
  const fileName = `warden-pg-report-${safeMonth}-${getIstCalendarParts().dateKey}.xlsx`;
  const fullPath = path.resolve(rootResolved, fileName);
  if (!fullPath.startsWith(rootResolved + path.sep)) {
    throw new AppError("Invalid backup report path.", 400, "INVALID_FILE_PATH");
  }
  const buffer = await generateMonthlyWorkbookBuffer(safeMonth);
  await fs.writeFile(fullPath, buffer, { mode: 0o600 });
  return { fullPath, fileName, sizeBytes: buffer.length };
}
