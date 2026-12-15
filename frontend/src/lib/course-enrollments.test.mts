import test from "node:test";
import assert from "node:assert/strict";
import {
  filterCourseEnrollments,
  formatEnrollmentAmount,
  mapCourseRegistrationRow,
} from "./course-enrollments.ts";

test("maps complete paid registration without fallback placeholders", () => {
  const row = {
    id: 101,
    course_id: 7,
    course_title: "Full Stack Web Development Bootcamp",
    course_price_inr: 1500,
    is_free: false,
    student_name: "Priya Deshmukh",
    student_email: "priya@example.com",
    student_phone: "+91 9876543210",
    amount: 1500,
    transaction_id: "pay_cf_1234567890abcd",
    status: "approved",
    created_at: "2026-12-10T10:00:00",
  };

  const mapped = mapCourseRegistrationRow(row);
  assert.equal(mapped.studentName, "Priya Deshmukh");
  assert.equal(mapped.studentEmail, "priya@example.com");
  assert.equal(mapped.studentPhone, "+91 9876543210");
  assert.equal(mapped.courseTitle, "Full Stack Web Development Bootcamp");
  assert.equal(mapped.amount.label, "₹1,500");
  assert.equal(mapped.amount.isFree, false);
  assert.equal(mapped.amount.isMissing, false);
  assert.equal(mapped.transactionId, "pay_cf_1234567890abcd");
  assert.equal(mapped.transactionDisplay, "pay_cf_1234567...");
});

test("handles missing amount, missing transaction_id, and null name without Free / Trial fallback", () => {
  const paidMissingPayment = {
    id: 102,
    course_id: 7,
    course_title: "AI Engineering Bootcamp",
    course_price_inr: 4999,
    is_free: false,
    student_name: null,
    student_email: "missing@example.com",
    student_phone: null,
    amount: null,
    transaction_id: null,
    status: "pending",
    created_at: null,
  };

  const mappedPaidMissing = mapCourseRegistrationRow(paidMissingPayment);
  assert.equal(mappedPaidMissing.studentName, "-");
  assert.equal(mappedPaidMissing.amount.label, "-");
  assert.equal(mappedPaidMissing.amount.isMissing, true);
  assert.equal(mappedPaidMissing.transactionDisplay, "-");

  const freeEnrollment = {
    id: 103,
    course_id: 8,
    course_title: "Git Foundations",
    course_price_inr: 0,
    is_free: true,
    student_name: "Ankit Joshi",
    student_email: "ankit@example.com",
    student_phone: "+91 9000011111",
    amount: 0,
    transaction_id: null,
    status: "approved",
  };

  const freeFmt = formatEnrollmentAmount(freeEnrollment);
  assert.equal(freeFmt.label, "Free");
  assert.equal(freeFmt.isFree, true);
  assert.equal(freeFmt.isMissing, false);

  const largeAmount = formatEnrollmentAmount({
    ...paidMissingPayment,
    amount: 125000,
  });
  assert.equal(largeAmount.label, "₹125,000");
});

test("filters safely by name, email, course title, transaction_id, and ignores null fields", () => {
  const rows = [
    {
      id: 1,
      course_id: 1,
      course_title: "Data Science & AI",
      student_name: "Rohan Verma",
      student_email: "ROHAN@example.com",
      student_phone: "+91 9911223344",
      amount: 999,
      transaction_id: "TXN_ALPHA_9001",
      status: "approved",
    },
    {
      id: 2,
      course_id: 2,
      course_title: null,
      student_name: null,
      student_email: null,
      student_phone: null,
      amount: null,
      transaction_id: null,
      status: "pending",
    },
  ];

  assert.equal(filterCourseEnrollments(rows, "rohan", "ALL").length, 1);
  assert.equal(filterCourseEnrollments(rows, "rohan@EXAMPLE.com", "ALL").length, 1);
  assert.equal(filterCourseEnrollments(rows, "data science", "ALL").length, 1);
  assert.equal(filterCourseEnrollments(rows, "txn_alpha_9001", "ALL").length, 1);
  assert.equal(filterCourseEnrollments(rows, "9911223344", "ALL").length, 1);
  assert.equal(filterCourseEnrollments(rows, "nonexistent", "ALL").length, 0);
  assert.equal(filterCourseEnrollments(rows, "", "PENDING").length, 1);
});
