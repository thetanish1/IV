import type { CourseRegistrationItem } from "../types";

export interface FormattedAmount {
  label: string;
  isFree: boolean;
  isMissing: boolean;
}

export interface MappedCourseEnrollment {
  id: number;
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  courseTitle: string;
  transactionId: string | null;
  transactionDisplay: string;
  amount: FormattedAmount;
  status: string;
  createdAt: string | null;
}

export function formatEnrollmentAmount(row: CourseRegistrationItem): FormattedAmount {
  const isFreeCourse = row.is_free === true || row.course_price_inr === 0;
  const hasAmount =
    row.amount !== null &&
    row.amount !== undefined &&
    typeof row.amount === "number" &&
    Number.isFinite(row.amount);

  if (hasAmount) {
    const numeric = Number(row.amount);
    if (numeric > 0) {
      return {
        label: `₹${numeric.toLocaleString()}`,
        isFree: false,
        isMissing: false,
      };
    }
    if (numeric === 0 && isFreeCourse) {
      return { label: "Free", isFree: true, isMissing: false };
    }
    return { label: "-", isFree: false, isMissing: true };
  }

  if (isFreeCourse) {
    return { label: "Free", isFree: true, isMissing: false };
  }

  return { label: "-", isFree: false, isMissing: true };
}

export function mapCourseRegistrationRow(row: CourseRegistrationItem): MappedCourseEnrollment {
  const rawTx = row.transaction_id ? String(row.transaction_id).trim() : "";
  const transactionId = rawTx.length > 0 ? rawTx : null;
  const transactionDisplay = transactionId
    ? transactionId.length > 18
      ? `${transactionId.slice(0, 14)}...`
      : transactionId
    : "-";

  return {
    id: row.id,
    studentName: row.student_name?.trim() || "-",
    studentEmail: row.student_email?.trim() || "-",
    studentPhone: row.student_phone?.trim() || "",
    courseTitle:
      row.course_title?.trim() ||
      (row.course_id != null ? `Course #${row.course_id}` : "-"),
    transactionId,
    transactionDisplay,
    amount: formatEnrollmentAmount(row),
    status: row.status?.trim() || "pending",
    createdAt: row.created_at ?? null,
  };
}

export function filterCourseEnrollments(
  registrations: CourseRegistrationItem[],
  searchTerm: string,
  statusFilter: string
): CourseRegistrationItem[] {
  const q = (searchTerm || "").trim().toLowerCase();
  const normalizedStatus = (statusFilter || "ALL").toLowerCase();

  return (registrations || []).filter((r) => {
    if (!r) return false;
    const matchSearch =
      !q ||
      (r.student_name ?? "").toLowerCase().includes(q) ||
      (r.student_email ?? "").toLowerCase().includes(q) ||
      (r.student_phone ?? "").toLowerCase().includes(q) ||
      (r.course_title ?? "").toLowerCase().includes(q) ||
      (r.transaction_id ?? "").toLowerCase().includes(q);

    const matchStatus =
      normalizedStatus === "all" ||
      (r.status ?? "").toLowerCase() === normalizedStatus;

    return matchSearch && matchStatus;
  });
}
