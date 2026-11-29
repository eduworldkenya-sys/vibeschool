import { Suspense } from "react";
import TuitionStudents from "@/components/vibetutor/TuitionStudents";

export default function OnlineTeacherLearnersPage() {
  return (
    <Suspense fallback={<p role="status">Loading learners…</p>}>
      <TuitionStudents home="/onlineteacherv1" homeLabel="Online Teacher" path="/onlineteacherv1/learners" />
    </Suspense>
  );
}
