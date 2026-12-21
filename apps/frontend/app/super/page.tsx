import type { Metadata } from "next";
import SurveyPreviewPage from "@/features/surveys/preview/SurveyPreviewPage";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function Page() {
  return <SurveyPreviewPage />;
}
