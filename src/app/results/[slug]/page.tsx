import { AuditReportView } from "@/components/audit/AuditReportView";

export default async function PublicResultPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <AuditReportView auditId={slug} publicOnly />;
}
