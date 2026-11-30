import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireApproved } from "@/lib/auth";
import { getRepaymentData } from "@/lib/repayments";
import { WorkspaceShell } from "@/components/workspace-shell";
import { RepaymentPanel } from "@/components/repayment-panel";
export default async function RepaymentDetail({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireApproved(), { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const data = await getRepaymentData(user.id, { entryId: id }); if (!data) notFound();
  return <WorkspaceShell user={user}><div className="page-heading"><div><span className="eyebrow">REPAYMENT DETAILS</span><h1>รายละเอียดการคืนเงิน</h1><p className="intro">{data.description}</p></div><Link className="button subtle" href="/couple">กลับบัญชีคู่</Link></div><RepaymentPanel key={`${user.id}:${id}`} initialData={data} entryId={id} /></WorkspaceShell>;
}
