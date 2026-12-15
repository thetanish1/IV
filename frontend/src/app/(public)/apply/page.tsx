"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import StudentInternshipApplyForm from "@/components/StudentInternshipApplyForm";

function ApplyPageInner() {
  const searchParams = useSearchParams();
  const initialRole = searchParams.get("role");
  return <StudentInternshipApplyForm initialRole={initialRole} />;
}

export default function InternshipApplyPage() {
  return (
    <Suspense fallback={<StudentInternshipApplyForm />}>
      <ApplyPageInner />
    </Suspense>
  );
}
